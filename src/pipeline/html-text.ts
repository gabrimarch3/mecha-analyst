/** HTML "cooked" di Discourse → testo pulito, preservando gli a capo di <br>, <p>, <li> ecc. */
import * as cheerio from "cheerio";

const BLOCKS = "p, li, div, h1, h2, h3, h4, h5, h6, tr, pre, ul, ol, table";

export function htmlToText(html: string): string {
  const $ = cheerio.load(`<div id="root">${html}</div>`);
  const root = $("#root");
  // Citazioni di altri post e anteprime link ripeterebbero combo non di questo torneo
  root.find("aside.quote, blockquote, aside.onebox, .lightbox-wrapper, img, script, style").remove();
  root.find("br").replaceWith("\n");
  root.find("li").each((_, el) => {
    $(el).prepend("• ");
  });
  root.find(BLOCKS).each((_, el) => {
    $(el).append("\n");
  });
  root.find("td, th").each((_, el) => {
    $(el).append(" ");
  });
  return root
    .text()
    .replace(/ /g, " ")
    .split("\n")
    .map((l) => l.replace(/[ \t]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
