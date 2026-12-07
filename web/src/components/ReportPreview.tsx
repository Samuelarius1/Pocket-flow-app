import { useMemo, useState } from 'react'
import { Copy, Download, FileText, Mail, MessageCircle, Printer, Share2 } from 'lucide-react'
import type { FinanceRecord } from '../finance-store'
import { formatLocalDate, localDateKey, localTodayKey } from '../date-utils'
import './ReportPreview.css'

type Props = { transactions: FinanceRecord[]; currency: string }

function digits(currency: string) {
  try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2 } catch { return 2 }
}

function money(minor: number, currency: string) {
  const places = digits(currency)
  const amount = minor / (10 ** places)
  try { return new Intl.NumberFormat(undefined, { style: 'currency', currency, minimumFractionDigits: places, maximumFractionDigits: places }).format(amount) }
  catch { return `${currency} ${amount.toFixed(places)}` }
}

function csvCell(value: string) {
  const safeValue = /^[=+\-@]/.test(value.trimStart()) ? `'${value}` : value
  return `"${safeValue.replaceAll('"', '""')}"`
}

export function ReportPreview({ transactions, currency }: Props) {
  const today = localTodayKey()
  const [startDate, setStartDate] = useState(`${today.slice(0, 7)}-01`)
  const [endDate, setEndDate] = useState(today)
  const [isOpen, setIsOpen] = useState(false)
  const [shareMessage, setShareMessage] = useState('')
  const reportTransactions = useMemo(() => transactions
    .filter((item) => item.data.currency === currency)
    .filter((item) => {
      const date = localDateKey(String(item.data.occurredAt || ''))
      return date >= startDate && date <= endDate
    })
    .sort((a, b) => String(a.data.occurredAt || '').localeCompare(String(b.data.occurredAt || ''))), [currency, endDate, startDate, transactions])
  const income = reportTransactions.filter((item) => item.data.kind === 'income').reduce((total, item) => total + Number(item.data.amountMinor || 0), 0)
  const expenses = reportTransactions.filter((item) => item.data.kind === 'expense').reduce((total, item) => total + Number(item.data.amountMinor || 0), 0)
  const transfers = reportTransactions.filter((item) => item.data.kind === 'transfer').reduce((total, item) => total + Number(item.data.amountMinor || 0), 0)
  const reportText = `PocketFlow transaction report\n${startDate} to ${endDate} · ${currency}\n${reportTransactions.length} transactions\nIncome: ${money(income, currency)}\nExpenses: ${money(expenses, currency)}\nNet: ${money(income - expenses, currency)}\nTransfers: ${money(transfers, currency)}\n\nExport the CSV from PocketFlow to share the full transaction details.`
  const emailSubject = `PocketFlow report: ${startDate} to ${endDate}`
  const encodedEmailBody = encodeURIComponent(reportText)

  async function copyReport() {
    try {
      await navigator.clipboard.writeText(reportText)
      setShareMessage('Report summary copied. Paste it into any messaging app.')
    } catch {
      setShareMessage('Clipboard access is unavailable. Use Download CSV or your device share option.')
    }
  }

  async function shareWithDevice() {
    if (navigator.share) {
      try {
        await navigator.share({ title: emailSubject, text: reportText })
        setShareMessage('Choose an app in the device share sheet to send this report summary.')
      } catch (error) {
        if (error instanceof Error && error.name !== 'AbortError') setShareMessage('Sharing was unavailable. Copy the summary or download the CSV instead.')
      }
      return
    }
    await copyReport()
  }

  function downloadCsv() {
    const headings = ['Date', 'Description', 'Category', 'Type', 'Amount', 'Currency']
    const lines = reportTransactions.map((item) => [
      localDateKey(String(item.data.occurredAt || '')),
      String(item.data.description || ''),
      String(item.data.category || ''),
      String(item.data.kind || ''),
      (Number(item.data.amountMinor || 0) / (10 ** digits(currency))).toFixed(digits(currency)),
      currency,
    ])
    const csv = [headings, ...lines].map((row) => row.map((cell) => csvCell(String(cell))).join(',')).join('\r\n')
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = `pocketflow-report-${startDate}-to-${endDate}.csv`
    link.click()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="report-builder panel" aria-labelledby="report-builder-title">
    <div className="report-builder-head"><span className="report-icon"><FileText size={18}/></span><div><h2 id="report-builder-title">Transaction report</h2><p>Preview, print, or export a date-bounded report in {currency}.</p></div></div>
    <div className="report-controls">
      <label className="form-field"><span>From</span><input type="date" value={startDate} max={endDate} onChange={(event) => setStartDate(event.target.value)}/></label>
      <label className="form-field"><span>To</span><input type="date" value={endDate} min={startDate} max={today} onChange={(event) => setEndDate(event.target.value)}/></label>
      <button className="button button-primary" onClick={() => { setShareMessage(''); setIsOpen(true) }}>Preview report</button>
    </div>
    {isOpen && <section className="report-preview" id="report-preview" aria-labelledby="report-title" aria-live="polite">
      <div className="report-preview-head"><div><p className="eyebrow">POCKETFLOW · FINANCIAL REPORT</p><h2 id="report-title">Transactions from {startDate} to {endDate}</h2><p>{reportTransactions.length} records · {currency}</p></div><div className="report-actions"><button className="button button-secondary" onClick={downloadCsv}><Download size={15}/>Download CSV</button><button className="button button-primary" onClick={() => window.print()}><Printer size={15}/>Print / Save PDF</button><button className="button button-secondary report-close" onClick={() => setIsOpen(false)}>Close</button></div></div>
      <div className="report-totals" aria-label="Report totals"><div><span>Income</span><strong>{money(income, currency)}</strong></div><div><span>Expenses</span><strong>{money(expenses, currency)}</strong></div><div><span>Net</span><strong>{money(income - expenses, currency)}</strong></div><div><span>Transfers</span><strong>{money(transfers, currency)}</strong></div></div>
      <div className="report-share" aria-label="Share report"><div className="report-share-copy"><strong>Share this report</strong><span>Send the summary now, or attach the downloaded CSV for full details.</span></div><div className="report-share-actions"><a className="button button-secondary" href={`https://wa.me/?text=${encodeURIComponent(reportText)}`} target="_blank" rel="noreferrer"><MessageCircle size={15}/>WhatsApp</a><a className="button button-secondary" href={`https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent(emailSubject)}&body=${encodedEmailBody}`} target="_blank" rel="noreferrer"><Mail size={15}/>Gmail</a><a className="button button-secondary" href={`https://outlook.live.com/mail/0/deeplink/compose?subject=${encodeURIComponent(emailSubject)}&body=${encodedEmailBody}`} target="_blank" rel="noreferrer"><Mail size={15}/>Outlook</a><button className="button button-secondary" onClick={() => void shareWithDevice()}><Share2 size={15}/>Instagram / more apps</button><button className="button button-secondary" onClick={() => void copyReport()}><Copy size={15}/>Copy summary</button></div>{shareMessage && <p className="report-share-status" role="status">{shareMessage}</p>}</div>
      {reportTransactions.length ? <div className="report-table-wrap"><table className="report-table"><thead><tr><th scope="col">Date</th><th scope="col">Description</th><th scope="col">Category</th><th scope="col">Type</th><th scope="col">Amount</th></tr></thead><tbody>{reportTransactions.map((item) => <tr key={item.id}><td>{formatLocalDate(String(item.data.occurredAt), undefined)}</td><td>{String(item.data.description || 'Transaction')}</td><td>{String(item.data.category || 'Uncategorized')}</td><td>{String(item.data.kind || 'transaction')}</td><td>{money(Number(item.data.amountMinor || 0), currency)}</td></tr>)}</tbody></table></div> : <p className="report-empty">No transactions were recorded in this date range.</p>}
    </section>}
  </section>
}
