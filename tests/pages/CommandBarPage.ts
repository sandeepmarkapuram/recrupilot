import { expect, type Locator, type Page } from '@playwright/test';

export class CommandBarPage {
  readonly input: Locator;
  readonly runButton: Locator;
  readonly voiceButton: Locator;
  readonly response: Locator;

  constructor(private readonly page: Page) {
    this.input = page.getByRole('textbox', { name: 'AI command' });
    this.runButton = page.getByRole('button', { name: /^Run$/ });
    this.voiceButton = page.getByRole('button', { name: 'Start voice command' });
    this.response = page.getByTestId('command-response');
  }

  quickPrompt(text: string | RegExp): Locator {
    return this.page.getByRole('banner').getByRole('button', { name: text });
  }

  async run(command: string): Promise<void> {
    await this.input.fill(command);
    await this.runButton.click();
  }

  async expectResponse(text: string | RegExp): Promise<void> {
    await expect(this.response).toContainText(text);
  }

  /** Toasts (role=status) shown after actions such as assigning or moving a candidate. */
  toast(text: string | RegExp): Locator {
    return this.page.getByRole('status').filter({ hasText: text });
  }
}
