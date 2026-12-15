export const Container = ({ children, className = '', ...props }) => (
  <div className={`max-w-6xl mx-auto px-4 sm:px-6 ${className}`} {...props}>
    {children}
  </div>
);

export const BtnPrimary = ({ children, className = '', type = 'button', ...props }) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center px-4 py-2 rounded-md bg-[var(--ac)] text-white font-medium hover:opacity-90 transition-opacity disabled:opacity-60 ${className}`}
    {...props}
  >
    {children}
  </button>
);

export const BtnSecondary = ({ children, className = '', type = 'button', ...props }) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center px-4 py-2 rounded-md border border-[var(--border)] text-[var(--fc)] font-medium hover:bg-[var(--bg-card)] transition-colors disabled:opacity-60 ${className}`}
    {...props}
  >
    {children}
  </button>
);

export const BtnGhost = ({ children, className = '', type = 'button', ...props }) => (
  <button
    type={type}
    className={`inline-flex items-center justify-center px-4 py-2 rounded-md text-[var(--fc-muted)] hover:text-[var(--ac)] hover:bg-[var(--bg-card)] transition-colors ${className}`}
    {...props}
  >
    {children}
  </button>
);
