import { expect, type Locator, type Page } from '@playwright/test';

export class TalentPoolPage {
  readonly search: Locator;
  readonly portalFilter: Locator;
  readonly cards: Locator;
  readonly drawer: Locator;
  readonly clientSelect: Locator;
  readonly assignButton: Locator;

  constructor(private readonly page: Page) {
    this.search = page.getByLabel('Search candidates');
    this.portalFilter = page.getByLabel('Filter by portal');
    this.cards = page.getByTestId('candidate-card');
    this.drawer = page.getByRole('dialog');
    this.clientSelect = this.drawer.getByLabel('Client', { exact: true });
    this.assignButton = this.drawer.getByRole('button', { name: /Assign to pipeline/ });
  }

  async goto(): Promise<void> {
    await this.page.goto('/candidates');
    await expect(this.page.getByRole('heading', { level: 1 })).toContainText('Talent Pool');
  }

  async searchFor(term: string): Promise<void> {
    await this.search.fill(term);
  }

  async openCandidate(name: string): Promise<void> {
    await this.page.getByRole('button', { name: `Open ${name}`, exact: true }).first().click();
    await expect(this.drawer).toBeVisible();
  }

  async closeDrawer(): Promise<void> {
    await this.drawer.getByRole('button', { name: 'Close panel' }).click();
    await expect(this.drawer).toBeHidden();
  }

  async assignToClient(clientName: string): Promise<void> {
    await this.clientSelect.selectOption({ label: clientName });
    await this.assignButton.click();
  }
}
