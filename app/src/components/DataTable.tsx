import { useId, type ReactNode } from "react";

/**
 * A data table that scrolls sideways in its own box on a narrow screen, so the page around it
 * still reflows at 320 CSS pixels (WCAG 1.4.10). The box is a region named by the table's
 * caption, and focusable, so it can be scrolled from the keyboard.
 */
export function DataTable({ caption, className, children }: { caption: ReactNode; className: string; children: ReactNode }) {
  const id = useId();
  return (
    <div className="table-scroll" role="region" aria-labelledby={id} tabIndex={0}>
      <table className={className}>
        <caption id={id}>{caption}</caption>
        {children}
      </table>
    </div>
  );
}
