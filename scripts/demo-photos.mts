// Draws the made-up receipts of the demo in public/demo, from what lib/demo.ts says. Run it after changing a receipt:
//   npx tsx scripts/demo-photos.mts
import { mkdirSync } from "node:fs";
import { chromium } from "@playwright/test";
import { demoReceipts } from "@/lib/demo";
import { paidWith } from "@/lib/check";
import { toPesos } from "@/lib/money";

const folder = "public/demo";
const tables = ["#8d7b68", "#75808a", "#a39480", "#6d7a6c"];

mkdirSync(folder, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 750, height: 1000 } });
for (const [index, [name, receipt]] of Object.entries(demoReceipts).entries()) {
  const app = paidWith(receipt.provider, "provider_name" in receipt ? receipt.provider_name : null);
  const blurry = name === "blurry";
  await page.setContent(`
    <style>
      body { margin: 0; height: 1000px; display: grid; place-items: center; overflow: hidden; font-family: sans-serif;
        background: radial-gradient(circle at ${30 + (index % 3) * 20}% 20%, #ffffff55, #0000 60%), ${tables[index % tables.length]}; }
      .phone { width: 470px; height: 800px; box-sizing: border-box; padding: 16px; border-radius: 56px; background: #18181a;
        box-shadow: 0 30px 60px #0007; transform: rotate(${[-2.5, 1.5, 3, -1][index % 4]}deg); ${blurry ? "filter: blur(11px);" : ""} }
      .screen { height: 100%; box-sizing: border-box; padding: 70px 30px 30px; border-radius: 42px; background: #fff; color: #18181a;
        display: flex; flex-direction: column; align-items: center; text-align: center; }
      .app { font-size: 30px; font-weight: 600; } .small { font-size: 21px; color: #6b6b72; }
      .amount { margin: 56px 0 10px; font-size: 62px; font-weight: 600; letter-spacing: -1px; }
      .line { width: 100%; margin: 46px 0; border-top: 3px dashed #c9c9ce; } .reference { margin-top: 10px; font-size: 29px; }
    </style>
    <div class="phone"><div class="screen">
      <div class="app">${app}</div>
      <div class="amount">${toPesos(receipt.amount_centavos)}</div>
      <div class="small">Sent to Bea's Store</div>
      <div class="line"></div>
      <div class="small">Reference number</div>
      <div class="reference">${receipt.reference_number}</div>
      <div class="small" style="margin-top: auto">Made-up receipt for the demo</div>
    </div></div>`);
  await page.screenshot({ path: `${folder}/${name}.jpg`, type: "jpeg", quality: 70 });
}
await browser.close();
