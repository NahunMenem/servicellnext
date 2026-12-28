"use client";

export function ConfirmSubmitButton({
  children,
  className = "button",
  question
}: {
  children: React.ReactNode;
  className?: string;
  question: string;
}) {
  return (
    <button
      className={className}
      onClick={(event) => {
        if (!window.confirm(question)) {
          event.preventDefault();
        }
      }}
      type="submit"
    >
      {children}
    </button>
  );
}
