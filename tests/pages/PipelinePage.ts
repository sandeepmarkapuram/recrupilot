import { expect, type Locator, type Page } from '@playwright/test';

export const STAGES = ['Sourced', 'AI Voice Screen', 'Submitted to Client', 'Client Interview', 'Offer', 'Hired'] as const;

export class PipelinePage {
  constructor(private readonly page: Page) {}

  async goto(): Promise<void> {
    await this.page.goto('/pipeline');
    await expect(this.page.getByRole('heading', { level: 1, name: 'Client Pipeline' })).toBeVisible();
  }

  column(stage: string): Locator {
    return this.page.getByRole('group', { name: `${stage} column` });
  }

  stageSelect(candidateName: string): Locator {
    return this.page.getByLabel(`Stage for ${candidateName}`);
  }

  async expectAllStages(): Promise<void> {
    for (const stage of STAGES) await expect(this.column(stage)).toBeVisible();
  }

  async moveTo(candidateName: string, stage: string): Promise<void> {
    await this.stageSelect(candidateName).first().selectOption(stage);
  }

  async expectInStage(candidateName: string, stage: string): Promise<void> {
    await expect(this.column(stage).getByLabel(`Stage for ${candidateName}`)).toBeVisible();
  }
}
