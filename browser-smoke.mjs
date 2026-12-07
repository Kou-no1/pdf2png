import assert from "node:assert/strict";
import {chromium} from "playwright";
import {createServer} from "node:http";
import {readFile} from "node:fs/promises";

function fixture(){
  const stream="0 0 0 rg 20 20 80 20 re f\n";
  const objects=[
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Count 2 /Kids [3 0 R 5 0 R] >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 100] /Resources << >> /Contents 4 0 R >>",
    "<< /Length "+Buffer.byteLength(stream)+" >>\nstream\n"+stream+"endstream",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 100 200] /Resources << >> >>"
  ];
  let pdf="%PDF-1.4\n";const offsets=[0];
  objects.forEach((obj,i)=>{offsets.push(Buffer.byteLength(pdf));pdf+=(i+1)+" 0 obj\n"+obj+"\nendobj\n"});
  const start=Buffer.byteLength(pdf);
  pdf+="xref\n0 "+offsets.length+"\n0000000000 65535 f \n"+offsets.slice(1).map(n=>String(n).padStart(10,"0")+" 00000 n \n").join("")+"trailer\n<< /Size "+offsets.length+" /Root 1 0 R >>\nstartxref\n"+start+"\n%%EOF\n";
  return Buffer.from(pdf);
}
const types={"index.html":"text/html","style.css":"text/css","app.mjs":"text/javascript","core.mjs":"text/javascript"};
const server=createServer(async(req,res)=>{
  const path=req.url==="/"?"index.html":req.url.slice(1);
  if(!Object.hasOwn(types,path)){res.writeHead(404);res.end();return}
  try{res.writeHead(200,{"Content-Type":types[path]+"; charset=utf-8"});res.end(await readFile(new URL(path,import.meta.url)))}catch{res.writeHead(500);res.end()}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
const browser=await chromium.launch({headless:true});
try{
  const page=await browser.newPage({viewport:{width:375,height:812},acceptDownloads:true});
  const errors=[];page.on("pageerror",error=>errors.push(error.message));
  await page.goto("http://127.0.0.1:"+server.address().port);
  assert.ok(await page.locator("#convert").isDisabled());
  await page.locator("#file").setInputFiles({name:"sample.pdf",mimeType:"application/pdf",buffer:fixture()});
  await page.waitForFunction(()=>!document.querySelector("#convert").disabled,{},{timeout:60000});
  assert.match(await page.locator("#fileMeta").textContent(),/2ページ/);
  await page.locator('input[name="trim"][value="0"]').check();
  await page.locator("#convert").click();
  await page.waitForFunction(()=>document.querySelectorAll(".card").length===2&&!document.querySelector("#download").disabled,{},{timeout:60000});
  assert.match(await page.locator(".carddetails .fine").first().textContent(),/600 × 300 px/);
  const dl=page.waitForEvent("download");await page.locator(".cardbuttons button").first().click();
  const png=await dl;assert.equal(png.suggestedFilename(),"sample_01.png");
  const p=await readFile(await png.path());assert.deepEqual([...p.subarray(0,8)],[137,80,78,71,13,10,26,10]);assert.equal(p.readUInt32BE(16),600);assert.equal(p.readUInt32BE(20),300);
  await page.locator(".thumb").first().click();assert.ok(await page.locator("#preview").isVisible());await page.locator("#closePreview").click();
  const z=page.waitForEvent("download");await page.locator("#download").click();const zip=await z;
  const b=await readFile(await zip.path());assert.equal(b.readUInt32LE(0),0x04034b50);assert.ok(b.includes(Buffer.from("sample_01.png"))&&b.includes(Buffer.from("sample_02.png")));
  await page.locator('input[name="scope"][value="range"]').check();await page.locator("#range").fill("2");await page.locator('input[name="format"][value="jpeg"]').check();await page.locator("#convert").click();
  await page.waitForFunction(()=>document.querySelectorAll(".card").length===1&&!document.querySelector("#download").disabled,{},{timeout:60000});
  const j=page.waitForEvent("download");await page.locator("#download").click();const jpg=await j;assert.equal(jpg.suggestedFilename(),"sample_02.jpg");
  const jpeg=await readFile(await jpg.path());assert.equal(jpeg.readUInt16BE(0),0xffd8);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=document.documentElement.clientWidth));
  await page.locator("#clear").click();assert.ok(await page.locator("#results").isHidden());
  assert.deepEqual(errors,[]);console.log("Browser smoke passed: PDF load, PNG, ZIP, range, JPEG, preview, mobile, clear.");
}finally{await browser.close();await new Promise(resolve=>server.close(resolve))}
