import { expect, test } from '@playwright/test';
import { CommandBarPage } from '../pages/CommandBarPage';
import { PipelinePage, STAGES } from '../pages/PipelinePage';
import { TalentPoolPage } from '../pages/TalentPoolPage';

test.describe('navigation', () => {
  test('root lands on the Talent Pool dashboard', async ({ page }) => {
    await page.goto('/');
    await expect(page).toHaveURL(/\/candidates$/);
    await expect(page.getByRole('heading', { level: 1 })).toContainText('Talent Pool');
  });

  test('sidebar reaches Talent Pool, Pipeline and Team & EOD', async ({ page }) => {
    await page.goto('/');
    const nav = page.getByRole('navigation', { name: 'Main' });

    await nav.getByRole('link', { name: 'Pipeline' }).click();
    await expect(page).toHaveURL(/\/pipeline$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Client Pipeline' })).toBeVisible();

    await nav.getByRole('link', { name: 'Team & EOD' }).click();
    await expect(page).toHaveURL(/\/team$/);
    await expect(page.getByRole('heading', { level: 1, name: 'TL Tasks & EOD Reviews' })).toBeVisible();

    await nav.getByRole('link', { name: 'Talent Pool' }).click();
    await expect(page).toHaveURL(/\/candidates$/);
  });
});

test.describe('command bar', () => {
  test('is visible with voice control and quick prompts', async ({ page }) => {
    await page.goto('/');
    const bar = new CommandBarPage(page);
    await expect(bar.input).toBeVisible();
    await expect(bar.voiceButton).toBeVisible();
    await expect(bar.quickPrompt(/Assign Priya/)).toBeVisible();
  });
});

test.describe('talent pool', () => {
  test('search filters candidates and shows an empty state', async ({ page }) => {
    const pool = new TalentPoolPage(page);
    await pool.goto();
    await expect(pool.cards.first()).toBeVisible();
    const total = await pool.cards.count();

    await pool.searchFor('Priya');
    await expect(pool.cards).toHaveCount(1);
    await expect(pool.cards.first()).toContainText('Priya');

    await pool.searchFor('zzz-no-such-candidate');
    await expect(pool.cards).toHaveCount(0);
    await expect(page.getByText('No candidates match your filters.')).toBeVisible();

    await pool.searchFor('');
    await expect(pool.cards).toHaveCount(total);
  });

  test('opens and closes the candidate slide-over drawer', async ({ page }) => {
    const pool = new TalentPoolPage(page);
    await pool.goto();
    await pool.searchFor('Priya');
    await pool.openCandidate('Priya Raman');

    await expect(pool.drawer).toHaveAccessibleName('Priya Raman');
    await expect(pool.drawer.getByRole('heading', { name: 'Priya Raman' })).toBeVisible();
    await expect(pool.clientSelect).toBeVisible();
    await expect(pool.assignButton).toBeDisabled();

    await pool.closeDrawer();
  });
});

test.describe('pipeline', () => {
  test('renders all six Kanban stages in order', async ({ page }) => {
    const pipeline = new PipelinePage(page);
    await pipeline.goto();
    await pipeline.expectAllStages();
    await expect(page.getByRole('group', { name: /column$/ })).toHaveCount(STAGES.length);
  });
});
