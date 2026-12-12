// Types for the parts of Google's sign-in script that we use.
export {};

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize(options: {
            client_id: string;
            callback: (response: { credential: string }) => void;
          }): void;
          renderButton(element: HTMLElement, options: { text?: string; width?: number }): void;
        };
      };
    };
  }
}
