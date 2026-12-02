import { createContext, useCallback, useContext, useMemo, useState } from 'react'

export const CURRENCIES = [
  { code: 'INR', symbol: '₹', locale: 'en-IN', name: 'Indian Rupee' },
  { code: 'USD', symbol: '$', locale: 'en-US', name: 'US Dollar' },
  { code: 'JPY', symbol: '¥', locale: 'ja-JP', name: 'Japanese Yen' },
  { code: 'EUR', symbol: '€', locale: 'de-DE', name: 'Euro' },
  { code: 'GBP', symbol: '£', locale: 'en-GB', name: 'British Pound' },
  { code: 'AED', symbol: 'د.إ', locale: 'ar-AE', name: 'UAE Dirham' },
]

const CURRENCY_STORAGE_KEY = 'freshstock-currency'
const CurrencyContext = createContext(null)

function getCurrency(code = 'INR') {
  return CURRENCIES.find((item) => item.code === code) || CURRENCIES[0]
}

export function formatCurrency(amount, currency = 'INR') {
  const selected = typeof currency === 'string' ? getCurrency(currency) : currency
  const fractionDigits = selected.code === 'JPY' ? 0 : 2
  return new Intl.NumberFormat(selected.locale, {
    style: 'currency',
    currency: selected.code,
    minimumFractionDigits: 0,
    maximumFractionDigits: fractionDigits,
  }).format(Number(amount) || 0)
}

export function CurrencyProvider({ children }) {
  const [currency, setCurrencyState] = useState(() => {
    try { return getCurrency(localStorage.getItem(CURRENCY_STORAGE_KEY)).code } catch { return 'INR' }
  })

  const setCurrency = useCallback((nextCurrency) => {
    const code = getCurrency(nextCurrency).code
    setCurrencyState(code)
    try { localStorage.setItem(CURRENCY_STORAGE_KEY, code) } catch { /* Storage can be unavailable in private browsing. */ }
  }, [])

  const value = useMemo(() => ({
    currency,
    currencies: CURRENCIES,
    setCurrency,
    formatCurrency: (amount) => formatCurrency(amount, currency),
  }), [currency, setCurrency])

  return <CurrencyContext.Provider value={value}>{children}</CurrencyContext.Provider>
}

export function useCurrency() {
  const context = useContext(CurrencyContext)
  if (!context) throw new Error('useCurrency must be used within a CurrencyProvider')
  return context
}
