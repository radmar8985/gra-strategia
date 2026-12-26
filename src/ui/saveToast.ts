import { SaveKind } from '../core/types';

const TOAST_VISIBLE_DURATION_MS = 2100;

export class SaveToastController {
  private readonly element: HTMLElement;
  private readonly iconElement: HTMLElement;
  private readonly textElement: HTMLElement;
  private hideTimeoutId: number | null = null;

  public constructor(hostParent: HTMLElement) {
    this.element = document.createElement('div');
    this.element.id = 'save-toast';
    this.element.className = 'save-toast';
    this.element.setAttribute('role', 'status');
    this.element.setAttribute('aria-live', 'polite');

    this.iconElement = document.createElement('span');
    this.iconElement.className = 'save-toast-icon';

    this.textElement = document.createElement('span');
    this.textElement.className = 'save-toast-text';

    this.element.append(this.iconElement, this.textElement);
    hostParent.appendChild(this.element);
  }

  public show(kind: SaveKind): void {
    if (this.hideTimeoutId !== null) {
      window.clearTimeout(this.hideTimeoutId);
      this.hideTimeoutId = null;
    }

    if (kind === 'manual') {
      this.iconElement.textContent = '✅';
      this.textElement.textContent = 'Gra zapisana';
      this.element.className = 'save-toast save-toast-manual save-toast-visible';
    } else {
      this.iconElement.textContent = '💾';
      this.textElement.textContent = 'Autozapis wykonany';
      this.element.className = 'save-toast save-toast-auto save-toast-visible';
    }

    this.hideTimeoutId = window.setTimeout(() => {
      this.hideTimeoutId = null;
      this.element.classList.remove('save-toast-visible');
    }, TOAST_VISIBLE_DURATION_MS);
  }

  public destroy(): void {
    if (this.hideTimeoutId !== null) {
      window.clearTimeout(this.hideTimeoutId);
      this.hideTimeoutId = null;
    }
    this.element.remove();
  }
}
