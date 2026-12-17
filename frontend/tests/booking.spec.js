import { test, expect } from "@playwright/test";
test("desktop checkout and admin reports, mobile catalogue", async ({
  page,
}) => {
  const click = (name) => page.getByText(name, { exact: true }).first().click();
  const capture = async (name) => {
    await page.evaluate(() => document.fonts.ready);
    await page.waitForLoadState("networkidle");
    // A wide seat map can scroll inside its panel. The whole page should still fit the phone.
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true);
    if (process.env.CAPTURE)
      await page.screenshot({
        path: "../docs/screenshots/" + name + ".jpg",
        quality: 86,
        fullPage: true,
      });
  };
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await expect(page.locator(".card")).toHaveCount(6);
  await expect(page.locator(".logo")).toHaveText("BookMovie");
  await expect(page.locator(".card img")).toHaveCount(6);
  await page
    .locator(".card img")
    .evaluateAll((images) =>
      Promise.all(images.map((image) => image.decode())),
    );
  await capture("home");
  await page.setViewportSize({ width: 390, height: 844 });
  await capture("mobile");
  // Empty results should recover as soon as the search changes.
  await page.getByPlaceholder("Search movies").fill("No such movie");
  await expect(page.getByText(/No movies match/)).toBeVisible();
  await expect(page.locator(".card")).toHaveCount(0);
  await page.getByPlaceholder("Search movies").fill("life of pi");
  await expect(page.locator(".card")).toHaveCount(1);
  await page.getByPlaceholder("Search movies").clear();
  await page.getByLabel("All genres").selectOption("Romance");
  await expect(page.locator(".card")).toHaveCount(1);
  await page.getByLabel("All genres").selectOption("");
  await click("Life of Pi");
  await expect(page.getByText(/After a shipwreck/)).toBeVisible();
  await page.goBack();
  await page.locator(".card").first().click();
  await page.locator(".slot").first().click();
  await page.getByRole("button", { name: /^A1 / }).click();
  await page.getByRole("button", { name: /^A2 / }).click();
  // Deselecting both seats must disable checkout and clear the old quote.
  const checkout = page.getByRole("button", { name: /Sign in to book/ });
  await page.getByRole("button", { name: /^A2 / }).click();
  await page.getByRole("button", { name: /^A1 / }).click();
  await expect(checkout).toBeDisabled();
  await expect(checkout).toContainText("₹0");
  await page.getByRole("button", { name: /^A1 / }).click();
  await page.getByRole("button", { name: /^A2 / }).click();
  await capture("mobile-seats");
  await page.setViewportSize({ width: 1440, height: 960 });
  await capture("seats");
  await page.getByText(/Sign in to book/).click();
  await click("Create account");
  await page.getByLabel("Email").fill("browser@example.test");
  await page.getByLabel("Password").fill("test-browser-pass");
  await click("Register");
  await page.getByText(/Confirm booking/).click();
  await expect(page.getByText("Your digital ticket")).toBeVisible();
  await expect(page.getByText(/A1, A2/)).toBeVisible();
  await expect(page.getByRole("status")).toHaveCount(0);
  await capture("ticket");
  await click("All tickets");
  page.on("dialog", (d) => d.accept());
  await click("Cancel ticket");
  await expect(page.getByText(/Refunded ·/)).toBeVisible();
  await page.getByLabel("My profile").click();
  await click("Sign out");
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await page.getByLabel("Email").fill("admin@demo.test");
  await page.getByLabel("Password").fill("CinemaDemo42!");
  await click("Continue");
  await page.locator(".bar").first().click();
  await page.getByRole("button", { name: "Occupancy" }).click();
  await expect(page.getByRole("status")).toHaveCount(0);
  await capture("admin");
  await page.getByRole("button", { name: "Movies" }).click();
  await page.getByLabel("Title").fill("First Light");
  await page.getByLabel("Minutes").fill("90");
  await click("Apply");
  await expect(page.getByRole("cell", { name: "First Light" })).toBeVisible();
  await click("Venues");
  await expect(
    page.getByRole("cell", { name: "Riverstone Cinema" }),
  ).toBeVisible();
  await click("Shows");
  await expect(page.getByText("Start UTC")).toBeVisible();
  await page.getByRole("button", { name: "Bookings" }).click();
  await expect(page.getByText("browser@example.test")).toBeVisible();
  await page
    .getByPlaceholder("Search by email, movie or booking ID")
    .fill("customer@demo.test");
  await expect(page.locator(".stub")).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("hold survives refresh and a lost checkout response replays the same sale", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.getByLabel("Email").fill("customer@demo.test");
  await page.getByLabel("Password").fill("CinemaDemo42!");
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(page.getByLabel("My profile")).toBeVisible();
  await page.goto("/#show/3");
  await page.getByLabel("Group budget").fill("400");
  await page.getByText("Suggest seats").click();
  await expect(page.locator(".picked")).toHaveCount(2);
  await page.getByText("Hold for 5 min").click();
  await expect(page.getByText(/Held for/)).toBeVisible();
  await page.reload();
  await expect(page.getByText("Release hold")).toBeVisible();
  await expect(page.locator(".picked")).toHaveCount(2);
  let original;
  await page.route(
    "**/api/bookings",
    async (route) => {
      // Simulate losing the response after MySQL has committed.
      const response = await route.fetch();
      expect(response.status()).toBe(201);
      original = await response.json();
      await route.abort();
    },
    { times: 1 },
  );
  await page.getByText(/Confirm booking/).click();
  await expect(page.getByText(/Retry booking/)).toBeVisible();
  await page.reload();
  await page.getByText(/Retry booking/).click();
  await expect(page.getByText("Your digital ticket")).toBeVisible();
  // Any ticket page would pass the heading check. It has to be the sale we interrupted.
  expect(page.url()).toContain("#ticket/" + original.id);
  page.on("dialog", (dialog) => dialog.accept());
  await page.getByText("Cancel ticket").click();
  await expect(page.getByText(/Refunded ·/)).toBeVisible();
  await page.goto("/#show/3");
  await page.getByLabel("Group budget").fill("400");
  await page.getByText("Join waitlist").click();
  await expect(page.getByText(/Watching for seats/)).toBeVisible();
  await page.getByText("My tickets", { exact: true }).first().click();
  await expect(page.getByText(/Matching seats were available/)).toBeVisible({
    timeout: 15000,
  });
  await page.getByText("Dismiss").click();
  await expect(page.getByText("Dismiss")).toHaveCount(0);
});
