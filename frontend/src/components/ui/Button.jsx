export function Button({ variant = 'primary', className = '', ...props }) {
  const base = 'btn'
  const map = {
    primary: 'btn-primary',
    secondary: 'btn-secondary',
    ghost: 'btn-ghost',
  }
  return <button className={`${base} ${map[variant] || map.primary} ${className}`.trim()} {...props} />
}

export function LinkButton({ href, variant = 'primary', className = '', children, ...props }) {
  const base = 'btn'
  const map = { primary: 'btn-primary', secondary: 'btn-secondary', ghost: 'btn-ghost' }
  return <a href={href} className={`${base} ${map[variant] || map.primary} ${className}`.trim()} {...props}>{children}</a>
}
