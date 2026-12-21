// Preserve local and offline use. Never forward search parameters or fragments.
if (["manabitane.jp", "kou-no1.github.io"].includes(location.hostname)) {
  location.replace("https://manabitane.jp/pdf/image/");
}
