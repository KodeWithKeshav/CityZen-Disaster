import { motion } from 'framer-motion'
import { LuLoaderCircle } from 'react-icons/lu'
import { spring } from './constants'

// Pill button in the style of Apple's system buttons.
export function Button({ variant = 'primary', loading = false, icon: Icon, children, className = '', ...props }) {
  const styles = {
    primary: 'bg-[#1d1d1f] text-white hover:bg-black disabled:bg-[#d2d2d7] disabled:text-white',
    blue: 'bg-[#0071e3] text-white hover:bg-[#0077ed] disabled:bg-[#d2d2d7]',
    secondary: 'bg-[#e8e8ed] text-[#1d1d1f] hover:bg-[#dcdce1] disabled:opacity-50',
    ghost: 'bg-transparent text-[#0066cc] hover:bg-[#0071e3]/[0.06] disabled:opacity-40',
    light: 'bg-white/90 text-[#1d1d1f] hover:bg-white shadow-[0_1px_3px_rgba(0,0,0,0.12)] backdrop-blur',
  }
  return (
    <motion.button
      type="button"
      whileTap={props.disabled || loading ? undefined : { scale: 0.96 }}
      transition={spring}
      className={`inline-flex items-center justify-center gap-2 rounded-[9999px] px-6 h-12 text-[15px] font-semibold
        tracking-[-0.01em] transition-colors duration-200 disabled:cursor-not-allowed select-none
        focus:outline-none focus-visible:ring-4 focus-visible:ring-[#0071e3]/30 ${styles[variant]} ${className}`}
      {...props}
      disabled={props.disabled || loading}
    >
      {loading ? <LuLoaderCircle className="w-[18px] h-[18px] animate-spin" /> : Icon && <Icon className="w-[18px] h-[18px]" />}
      {children}
    </motion.button>
  )
}

// Three-segment progress bar; the active segment fills with a spring.
export function StepProgress({ steps, current }) {
  return (
    <div className="flex items-center gap-2" role="list" aria-label="Progress">
      {steps.map((label, i) => (
        <div key={label} className="flex-1 min-w-0" role="listitem" aria-current={i === current ? 'step' : undefined}>
          <div className="h-[5px] rounded-[9999px] bg-black/[0.08] overflow-hidden">
            <motion.div
              className="h-full rounded-[9999px] bg-[#1d1d1f]"
              initial={false}
              animate={{ width: i <= current ? '100%' : '0%' }}
              transition={{ type: 'spring', stiffness: 160, damping: 26 }}
            />
          </div>
          <p className={`mt-2 text-[12px] font-medium truncate transition-colors duration-300 ${
            i === current ? 'text-[#1d1d1f]' : i < current ? 'text-[#6e6e73]' : 'text-[#aeaeb2]'}`}>
            {label}
          </p>
        </div>
      ))}
    </div>
  )
}

export function StepHeading({ title, hint }) {
  return (
    <div className="mb-6">
      <h2 className="text-[28px] sm:text-[32px] leading-[1.1] font-semibold tracking-[-0.025em] text-[#1d1d1f]">{title}</h2>
      {hint && <p className="mt-2 text-[16px] leading-snug text-[#6e6e73]">{hint}</p>}
    </div>
  )
}

// iOS-style switch.
export function Toggle({ checked, onChange, label, description }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center justify-between gap-4 text-left py-1 focus:outline-none group"
    >
      <span className="min-w-0">
        <span className="block text-[15px] font-medium text-[#1d1d1f]">{label}</span>
        {description && <span className="block text-[13px] text-[#6e6e73] mt-0.5">{description}</span>}
      </span>
      <span className={`relative flex-shrink-0 w-[51px] h-[31px] rounded-[9999px] transition-colors duration-300
        group-focus-visible:ring-4 group-focus-visible:ring-[#0071e3]/30 ${checked ? 'bg-[#34c759]' : 'bg-[#e9e9eb]'}`}>
        <motion.span
          className="absolute top-[2px] left-[2px] w-[27px] h-[27px] rounded-[9999px] bg-white shadow-[0_3px_8px_rgba(0,0,0,0.15),0_1px_1px_rgba(0,0,0,0.16)]"
          animate={{ x: checked ? 20 : 0 }}
          transition={spring}
        />
      </span>
    </button>
  )
}

// Small status pill used for inline AI feedback.
export function StatusPill({ tone = 'neutral', icon: Icon, children }) {
  const tones = {
    neutral: 'bg-black/[0.05] text-[#6e6e73]',
    good: 'bg-[#34c759]/[0.12] text-[#248a3d]',
    warn: 'bg-[#ff9f0a]/[0.14] text-[#b25000]',
    bad: 'bg-[#ff3b30]/[0.12] text-[#d70015]',
    info: 'bg-[#0071e3]/10 text-[#0066cc]',
  }
  return (
    <motion.span
      layout
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -4 }}
      transition={spring}
      className={`inline-flex items-center gap-1.5 rounded-[9999px] px-3 py-1.5 text-[13px] font-medium ${tones[tone]}`}
    >
      {Icon && <Icon className="w-[14px] h-[14px] flex-shrink-0" />}
      <span>{children}</span>
    </motion.span>
  )
}
