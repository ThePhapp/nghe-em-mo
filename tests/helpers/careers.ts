import type { Page } from "@playwright/test";
export async function chooseCareer(page: Page, name: string) {
  await page.locator(".career-choice").click();
  const dialog = page.getByRole("dialog");
  if (name === "other")
    await dialog.getByRole("button", { name: /Nghề khác của em/ }).click();
  else {
    await dialog.getByLabel("Tìm nghề nghiệp").fill(name);
    await dialog.getByRole("button", { name, exact: true }).click();
  }
}
