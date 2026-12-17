import { devices, expect, test } from '@playwright/test'

test('opens the mobile workspace and applies filters with touch controls', async ({ browser, browserName, baseURL }) => {
  test.skip(browserName === 'firefox', 'Firefox does not support Playwright mobile device emulation.')
  const mobile = browserName === 'webkit' ? devices['iPhone 13'] : devices['Pixel 7']
  const context = await browser.newContext({ ...mobile, baseURL })
  try {
    const page = await context.newPage()
    await page.goto('/login')
    await page.getByLabel('Email address').fill('shivaradiumunr@gmail.com')
    await page.getByLabel('Password', { exact: true }).fill('PrintFlow123')
    await page.getByRole('button', { name: 'Sign in', exact: true }).tap()
    await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
    const nav = page.getByRole('navigation', { name: 'Mobile navigation' })
    await nav.getByRole('link', { name: 'Orders' }).tap()
    await page.getByRole('button', { name: 'Filters' }).tap()
    const sheet = page.getByRole('dialog', { name: 'Order filters' })
    await expect(sheet).toBeVisible()
    await sheet.getByRole('group', { name: 'Production status' }).getByRole('button', { name: 'Ready' }).tap()
    await sheet.getByRole('button', { name: 'Done' }).tap()
    await expect(sheet).toHaveCount(0)
    await expect(page.locator('.order-card').first()).toContainText('Ready')
    await nav.getByRole('button', { name: 'More' }).tap()
    await page.getByRole('dialog').getByRole('link', { name: 'Reports' }).tap()
    await expect(page.getByRole('heading', { name: 'Reports', exact: true })).toBeVisible()
  } finally {
    await context.close()
  }
})

