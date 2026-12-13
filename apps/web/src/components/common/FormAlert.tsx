// A form-level error under the fields (a wrong password, a reached limit),
// read out by screen readers as soon as it appears.
export function FormAlert({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-red-600 dark:text-red-400">
      {message}
    </p>
  );
}
