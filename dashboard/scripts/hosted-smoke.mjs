import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

export async function checkHosted(page, {url,email,password,brandId,draftId}) {
  const auth = [email,password,brandId,draftId];
  if (auth.some(Boolean) && !auth.every(Boolean)) {
    throw Error("Configure both test credentials, the brand ID and the calendar draft ID together.");
  }
  const response = await page.goto(url);
  assert.ok(response?.ok(), "Dashboard did not return a successful response");
  assert.equal(new URL(page.url()).origin,new URL(url).origin,"Dashboard redirected to another origin");
  const login = page.getByRole("button",{name:"Sign in",exact:true});
  await login.waitFor();
  assert.equal(await page.getByText("Supabase environment configuration missing.").count(),0,"Dashboard needs Supabase configuration");
  if (!email) {
    console.log("Public sign-in page passed. Authenticated handoff was skipped.");
    return;
  }
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await login.click();
  await page.getByRole("button",{name:"Sign out"}).waitFor();
  await page.reload();
  const scope = page.getByLabel("Working brand");
  await scope.selectOption(brandId);
  await page.getByRole("navigation").getByRole("button",{name:/^(Studio|Create)$/}).click();
  await page.getByRole("button",{name:"Slideshows",exact:true}).click();
  await page.locator(".toolbar").getByRole("button",{name:"+ Create slideshow",exact:true}).click();
  const picker = page.getByLabel("Start from calendar draft");
  await picker.selectOption(draftId);
  const title = await picker.locator("option:checked").textContent();
  assert.ok(title?.trim(),"Fixture draft needs a title");
  assert.equal(await page.getByLabel("Title",{exact:true}).inputValue(),title);
  assert.equal(await page.getByLabel("Brand",{exact:true}).inputValue(),brandId);
  await page.getByRole("button",{name:"Sign out"}).click();
  await login.waitFor();
  console.log("Sign-in, session reload and calendar draft handoff into the slideshow form passed.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { DASHBOARD_URL:url, SMOKE_EMAIL:email, SMOKE_PASSWORD:password, SMOKE_BRAND_ID:brandId, SMOKE_DRAFT_ID:draftId } = process.env;
  if (!url || new URL(url).protocol !== "https:") throw Error("Set DASHBOARD_URL to the deployed HTTPS dashboard.");
  const browser = await chromium.launch();
  try {
    await checkHosted(await browser.newPage(),{url,email,password,brandId,draftId});
  } finally {
    await browser.close();
  }
}
