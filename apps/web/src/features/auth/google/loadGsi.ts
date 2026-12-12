let loading: Promise<void> | null = null;

// Adds Google's sign-in script to the page once. Only the login and register
// pages call this, so other pages never download it.
export function loadGoogleScript(): Promise<void> {
  if (window.google) return Promise.resolve();

  loading ??= new Promise<void>((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null; // allow another try
      script.remove();
      reject(new Error('Could not load Google sign-in'));
    };
    document.head.appendChild(script);
  });

  return loading;
}
