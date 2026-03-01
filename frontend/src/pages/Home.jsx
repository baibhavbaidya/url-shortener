import { useState, useEffect } from 'react'
import { useNavigate, useLocation } from 'react-router-dom'
import axios from 'axios'

export default function Home() {
  const navigate = useNavigate()
  const location = useLocation()

  const [url, setUrl] = useState('')
  const [customCode, setCustomCode] = useState('')
  const [result, setResult] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const [copied, setCopied] = useState(false)
  const [showShare, setShowShare] = useState(false)

  useEffect(() => {
    const navigatedBack = sessionStorage.getItem('navigatedBack')

    if (navigatedBack === 'true') {
      const savedUrl = sessionStorage.getItem('lastUrl')
      const savedResult = sessionStorage.getItem('lastResult')
      if (savedUrl) setUrl(savedUrl)
      if (savedResult) setResult(JSON.parse(savedResult))
      sessionStorage.removeItem('navigatedBack')
    } else {
      sessionStorage.removeItem('lastUrl')
      sessionStorage.removeItem('lastResult')
    }
  }, [])

  const handleShorten = async () => {
    if (!url.trim()) return
    sessionStorage.setItem('lastUrl', url)
    setLoading(true)
    setError('')
    setResult(null)

    try {
      const res = await axios.post('http://localhost:3000/shorten', {
        url: url.trim(),
        customCode: customCode.trim() || undefined,
      })
      setResult(res.data)
      sessionStorage.setItem('lastResult', JSON.stringify(res.data))
    } catch (err) {
      if (err.response?.status === 409) {
        setError('That custom code is already taken. Try another.')
      } else if (err.response?.status === 400) {
        setError('Please enter a valid URL.')
      } else if (err.response?.status === 429) {
        setError('Too many requests. Please slow down.')
      } else {
        setError('Something went wrong. Please try again.')
      }
    } finally {
      setLoading(false)
    }
  }

  const handleCopy = () => {
    navigator.clipboard.writeText(result.shortUrl)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleShorten()
  }

  return (
    <div style={styles.page}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.logo}>Snip.ly</div>
        <div style={styles.tagline}>Make your URL a Shawtieee</div>
        <button
          style={{
            marginTop: '10px',
            background: 'transparent',
            border: '1.5px solid #1a1a1a',
            borderRadius: '8px',
            padding: '8px 16px',
            fontSize: '13px',
            fontWeight: '600',
            cursor: 'pointer',
            fontFamily: 'inherit',
          }}
          onClick={() => navigate('/analytics')}
        >
          View Analytics →
        </button>
      </div>

      {/* Main Card */}
      <div style={styles.card}>
        <h1 style={styles.title}>Shorten any URL,<br />instantly.</h1>
        <p style={styles.subtitle}>
          No cap, the fastest URL shortener you'll ever use.
        </p>

        <div style={styles.inputGroup}>
          <input
            style={styles.input}
            type="text"
            placeholder="Paste your long URL here..."
            value={url}
            onChange={e => setUrl(e.target.value)}
            onKeyDown={handleKeyDown}
          />
          <button
            style={{
              ...styles.button,
              opacity: loading ? 0.7 : 1,
              cursor: loading ? 'not-allowed' : 'pointer'
            }}
            onClick={handleShorten}
            disabled={loading}
          >
            {loading ? 'Shortening...' : 'Shorten →'}
          </button>
        </div>

        <div style={styles.customRow}>
          <span style={styles.customLabel}>Custom code (optional):</span>
          <input
            style={styles.customInput}
            type="text"
            placeholder="e.g. my-link"
            value={customCode}
            onChange={e => setCustomCode(e.target.value)}
            onKeyDown={handleKeyDown}
          />
        </div>

        {error && (
          <div style={styles.error}>⚠ {error}</div>
        )}

        {result && (
          <div style={styles.result}>
            <div style={styles.resultHeader}>🎉 Your short URL is ready!</div>

            <div style={styles.resultRow}>
              <span style={styles.shortUrl}>{result.shortUrl}</span>
              <button style={styles.copyBtn} onClick={handleCopy}>
                {copied ? '✓ Copied!' : 'Copy'}
              </button>
              <button style={styles.shareBtn} onClick={() => setShowShare(!showShare)}>
                Share
              </button>
            </div>

            {showShare && (
              <div style={styles.shareRow}>
                <a
                  href={`https://wa.me/?text=${encodeURIComponent('Check this out: ' + result.shortUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{...styles.shareIcon, background: '#25D366'}}
                >
                  WhatsApp
                </a>
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent('Check this out: ' + result.shortUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{...styles.shareIcon, background: '#000'}}
                >
                  X
                </a>
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(result.shortUrl)}`}
                  target="_blank"
                  rel="noreferrer"
                  style={{...styles.shareIcon, background: '#1877F2'}}
                >
                  Facebook
                </a>
                <a
                  href={`https://www.instagram.com/`}
                  target="_blank"
                  rel="noreferrer"
                  style={{...styles.shareIcon, background: '#E1306C'}}
                >
                  Instagram
                </a>
              </div>
            )}

            <div style={styles.resultMeta}>
              Original: <span style={styles.originalUrl}>{result.originalUrl.substring(0, 60)}{result.originalUrl.length > 60 ? '...' : ''}</span>
            </div>
            <button
  style={styles.analyticsBtn}
  onClick={() => navigate(`/analytics/${result.shortCode}`, { state: { fromAnalytics: true } })}
>
  View Analytics →
</button>
          </div>
        )}
      </div>

      {/* Tech Stack Pills */}
      <div style={styles.pills}>
        {['Redis', 'Kafka', 'Postgres', 'Docker', 'Node.js'].map(tech => (
          <span key={tech} style={styles.pill}>{tech}</span>
        ))}
      </div>
    </div>
  )
}

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '16px',
    gap: '20px',
    boxSizing: 'border-box',
  },
  header: {
    textAlign: 'center',
  },
  logo: {
    fontSize: '26px',
    fontWeight: '800',
    color: '#1a1a1a',
  },
  tagline: {
    fontSize: '13px',
    color: '#6b7280',
    marginTop: '4px',
  },
  card: {
    background: '#fff',
    border: '2.5px solid #1a1a1a',
    borderRadius: '20px',
    padding: '24px',
    width: '100%',
    maxWidth: '620px',
    boxShadow: '6px 6px 0px #1a1a1a',
    boxSizing: 'border-box',
  },
  title: {
    fontSize: '28px',
    fontWeight: '800',
    color: '#1a1a1a',
    lineHeight: '1.2',
    marginBottom: '8px',
  },
  subtitle: {
    fontSize: '13px',
    color: '#6b7280',
    marginBottom: '24px',
    lineHeight: '1.5',
  },
  inputGroup: {
    display: 'flex',
    gap: '10px',
    marginBottom: '12px',
    flexWrap: 'wrap',
  },
  input: {
    flex: '1 1 200px',
    minWidth: '0',
    padding: '13px 14px',
    fontSize: '14px',
    border: '2px solid #1a1a1a',
    borderRadius: '10px',
    outline: 'none',
    fontFamily: 'inherit',
    background: '#fafafa',
  },
  button: {
    padding: '13px 20px',
    fontSize: '14px',
    fontWeight: '700',
background: '#7c3aed',
    color: '#fff',
    border: '2px solid #1a1a1a',
    borderRadius: '10px',
    cursor: 'pointer',
    whiteSpace: 'nowrap',
    fontFamily: 'inherit',
    boxShadow: '3px 3px 0px #1a1a1a',
  },
  customRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '20px',
    flexWrap: 'wrap',
  },
  customLabel: {
    fontSize: '13px',
    color: '#6b7280',
    whiteSpace: 'nowrap',
  },
  customInput: {
    flex: '1 1 120px',
    minWidth: '0',
    padding: '8px 12px',
    fontSize: '13px',
    border: '1.5px solid #d1d5db',
    borderRadius: '8px',
    outline: 'none',
    fontFamily: 'inherit',
  },
  error: {
    background: '#fef2f2',
    border: '1.5px solid #fca5a5',
    borderRadius: '8px',
    padding: '12px 16px',
    fontSize: '14px',
    color: '#dc2626',
    marginBottom: '16px',
  },
  result: {
    background: '#f5f3ff',
    border: '2px solid #7c3aed',
    borderRadius: '12px',
    padding: '18px',
    marginTop: '8px',
  },
  resultHeader: {
    fontSize: '14px',
    fontWeight: '600',
    color: '#7c3aed',
    marginBottom: '10px',
  },
  resultRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    marginBottom: '10px',
    flexWrap: 'wrap',
  },
  shortUrl: {
    fontSize: '16px',
    fontWeight: '700',
    color: '#1a1a1a',
    flex: 1,
    wordBreak: 'break-all',
    minWidth: '0',
  },
  copyBtn: {
    padding: '8px 16px',
    fontSize: '13px',
    fontWeight: '600',
    background: '#7c3aed',
    color: '#fff',
    border: 'none',
    borderRadius: '8px',
    cursor: 'pointer',
    fontFamily: 'inherit',
    whiteSpace: 'nowrap',
  },
  shareBtn: {
    padding: '8px 16px',
    fontSize: '13px',
    fontWeight: '600',
    background: '#fff',
    color: '#1a1a1a',
    border: '1.5px solid #1a1a1a',
    borderRadius: '8px',
    cursor: 'pointer',
    fontFamily: 'inherit',
    whiteSpace: 'nowrap',
  },
  shareRow: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap',
    marginBottom: '12px',
  },
  shareIcon: {
    padding: '8px 14px',
    borderRadius: '8px',
    fontSize: '12px',
    fontWeight: '600',
    color: '#fff',
    textDecoration: 'none',
    whiteSpace: 'nowrap',
  },
  resultMeta: {
    fontSize: '12px',
    color: '#6b7280',
    marginBottom: '12px',
    wordBreak: 'break-all',
  },
  originalUrl: {
    color: '#374151',
  },
  analyticsBtn: {
    background: 'transparent',
    border: '1.5px solid #7c3aed',
    color: '#7c3aed',
    padding: '8px 16px',
    borderRadius: '8px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  pills: {
    display: 'flex',
    gap: '8px',
    flexWrap: 'wrap',
    justifyContent: 'center',
    maxWidth: '620px',
    width: '100%',
  },
  pill: {
    background: '#fff',
    border: '1.5px solid #1a1a1a',
    borderRadius: '999px',
    padding: '6px 14px',
    fontSize: '12px',
    fontWeight: '600',
    color: '#1a1a1a',
  },
}