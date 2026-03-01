import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import axios from 'axios'

export default function Analytics() {
  const { shortCode: paramCode } = useParams()
  const navigate = useNavigate()
  const [shortCode, setShortCode] = useState(paramCode || '')
  const [inputCode, setInputCode] = useState(paramCode || '')
  const [data, setData] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (paramCode) fetchAnalytics(paramCode)
  }, [paramCode])

  const fetchAnalytics = async (code) => {
    if (!code.trim()) return
    setLoading(true)
    setError('')
    setData(null)
    try {
      const res = await axios.get(`http://localhost:3000/analytics/${code.trim()}`)
      setData(res.data)
      setShortCode(code.trim())
    } catch (err) {
      if (err.response?.status === 404) {
        setError('Short URL not found.')
      } else {
        setError('Failed to load analytics.')
      }
    } finally {
      setLoading(false)
    }
  }

  const anonymizeIP = (ip) => {
  if (!ip) return '—'
  // handle IPv4
  const v4 = ip.replace('::ffff:', '')
  const parts = v4.split('.')
  if (parts.length === 4) {
    return `${parts[0]}.${parts[1]}.*.*`
  }
  // handle IPv6 - just show first segment
  return ip.substring(0, 8) + '...'
}

  return (
    <div style={styles.page}>
      {/* Top Bar */}
      <div style={styles.topBar}>
       <button style={styles.backBtn} onClick={() => {
  sessionStorage.setItem('navigatedBack', 'true')
  navigate('/', { state: { fromAnalytics: true } })
}}>← Back</button>
        <div style={styles.logo}>Snip.ly</div>
      </div>

      {/* Search Card */}
      <div style={styles.card}>
        <div style={styles.cardLabel}>Analytics Lookup</div>
        <h2 style={styles.cardTitle}>Check any link's stats</h2>
        <p style={styles.cardSubtitle}>Paste a short code or full short URL below</p>
        <div style={styles.searchRow}>
          <input
            style={styles.searchInput}
            type="text"
            placeholder="e.g. pZI3AL2 or localhost:3000/pZI3AL2"
            value={inputCode}
            onChange={e => setInputCode(e.target.value)}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                const code = e.target.value.trim().split('/').pop()
                fetchAnalytics(code)
              }
            }}
          />
          <button
            style={{
              ...styles.searchBtn,
              opacity: loading ? 0.7 : 1,
              cursor: loading ? 'not-allowed' : 'pointer'
            }}
            onClick={() => {
              const code = inputCode.trim().split('/').pop()
              fetchAnalytics(code)
            }}
            disabled={loading}
          >
            {loading ? '...' : 'Search →'}
          </button>
        </div>
      </div>

      {error && (
        <div style={styles.errorCard}>⚠ {error}</div>
      )}

      {data && (
        <>
          {/* URL Info */}
          <div style={styles.card}>
            <div style={styles.cardLabel}>Tracking</div>
            <div style={styles.shortCodeDisplay}>/{shortCode}</div>
            <div style={styles.originalUrl}>
              → {data.url.original_url.substring(0, 80)}{data.url.original_url.length > 80 ? '...' : ''}
            </div>
            <div style={styles.createdAt}>
              Created {new Date(data.url.created_at).toLocaleDateString('en-US', {
                year: 'numeric', month: 'long', day: 'numeric'
              })}
            </div>
          </div>

          {/* Stats Row */}
          <div style={styles.statsRow}>
            <div style={styles.statCard}>
              <div style={styles.statNumber}>{data.analytics.total_clicks || 0}</div>
              <div style={styles.statLabel}>Total Clicks</div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statNumber}>{data.analytics.unique_visitors || 0}</div>
              <div style={styles.statLabel}>Unique Visitors</div>
            </div>
            <div style={styles.statCard}>
              <div style={styles.statNumber}>
                {data.analytics.last_click
                  ? new Date(data.analytics.last_click).toLocaleDateString()
                  : '—'}
              </div>
              <div style={styles.statLabel}>Last Click</div>
            </div>
          </div>

          {/* Recent Clicks */}
          <div style={styles.card}>
            <div style={styles.cardLabel}>Recent Clicks</div>
            {data.recentClicks.length === 0 ? (
              <div style={styles.noClicks}>No clicks yet. Share your link!</div>
            ) : (
              <div style={styles.tableWrapper}>
                <table style={styles.table}>
                  <thead>
                    <tr>
                      <th style={styles.th}>Time</th>
                      <th style={styles.th}>IP Address</th>
                      <th style={styles.th}>Referer</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recentClicks.map((click, i) => (
                      <tr key={i}>
                        <td style={styles.td}>{new Date(click.clicked_at).toLocaleTimeString()}</td>
                        <td style={styles.td}>{click.ip_address ? anonymizeIP(click.ip_address) : '—'}</td>
                        <td style={styles.td}>{click.referer || 'Direct'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          <div style={styles.techNote}>
            Click events are streamed through Kafka, processed asynchronously by a dedicated worker, and persisted in Postgres — all in real time.
          </div>
        </>
      )}
    </div>
  )
}

const styles = {
  page: {
    minHeight: '100vh',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    padding: '16px',
    gap: '16px',
    boxSizing: 'border-box',
  },
  topBar: {
    width: '100%',
    maxWidth: '700px',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backBtn: {
    background: 'transparent',
    border: '1.5px solid #1a1a1a',
    borderRadius: '8px',
    padding: '8px 14px',
    fontSize: '13px',
    fontWeight: '600',
    cursor: 'pointer',
    fontFamily: 'inherit',
  },
  logo: {
    fontSize: '20px',
    fontWeight: '800',
    color: '#1a1a1a',
  },
  card: {
    background: '#fff',
    border: '2.5px solid #1a1a1a',
    borderRadius: '20px',
    padding: '24px',
    width: '100%',
    maxWidth: '700px',
    boxShadow: '5px 5px 0px #1a1a1a',
    boxSizing: 'border-box',
  },
  cardLabel: {
    fontSize: '11px',
    fontWeight: '700',
    color: '#7c3aed',
    textTransform: 'uppercase',
    letterSpacing: '1px',
    marginBottom: '6px',
  },
  cardTitle: {
    fontSize: '22px',
    fontWeight: '800',
    color: '#1a1a1a',
    marginBottom: '4px',
  },
  cardSubtitle: {
    fontSize: '13px',
    color: '#6b7280',
    marginBottom: '16px',
  },
  searchRow: {
    display: 'flex',
    gap: '10px',
    flexWrap: 'wrap',
  },
  searchInput: {
    flex: 1,
    minWidth: '0',
    padding: '12px 14px',
    fontSize: '14px',
    border: '2px solid #1a1a1a',
    borderRadius: '10px',
    outline: 'none',
    fontFamily: 'inherit',
    background: '#fafafa',
  },
  searchBtn: {
    padding: '12px 20px',
    fontSize: '14px',
    fontWeight: '700',
    background: '#7c3aed',
    color: '#fff',
    border: '2px solid #1a1a1a',
    borderRadius: '10px',
    cursor: 'pointer',
    fontFamily: 'inherit',
    boxShadow: '3px 3px 0px #1a1a1a',
    whiteSpace: 'nowrap',
  },
  errorCard: {
    background: '#fef2f2',
    border: '1.5px solid #fca5a5',
    borderRadius: '12px',
    padding: '14px 18px',
    fontSize: '14px',
    color: '#dc2626',
    width: '100%',
    maxWidth: '700px',
    boxSizing: 'border-box',
  },
  shortCodeDisplay: {
    fontSize: '26px',
    fontWeight: '800',
    color: '#1a1a1a',
    marginBottom: '6px',
  },
  originalUrl: {
    fontSize: '13px',
    color: '#6b7280',
    marginBottom: '6px',
    wordBreak: 'break-all',
  },
  createdAt: {
    fontSize: '12px',
    color: '#9ca3af',
  },
  statsRow: {
    display: 'flex',
    gap: '12px',
    width: '100%',
    maxWidth: '700px',
    flexWrap: 'wrap',
  },
  statCard: {
    flex: '1 1 120px',
    background: '#fff',
    border: '2.5px solid #1a1a1a',
    borderRadius: '16px',
    padding: '16px',
    textAlign: 'center',
    boxShadow: '4px 4px 0px #1a1a1a',
    boxSizing: 'border-box',
  },
  statNumber: {
    fontSize: '28px',
    fontWeight: '800',
    color: '#7c3aed',
    marginBottom: '4px',
  },
  statLabel: {
    fontSize: '12px',
    color: '#6b7280',
    fontWeight: '600',
  },
  tableWrapper: {
    overflowX: 'auto',
    marginTop: '12px',
  },
  table: {
    width: '100%',
    borderCollapse: 'collapse',
    minWidth: '400px',
  },
  th: {
    textAlign: 'left',
    fontSize: '12px',
    fontWeight: '700',
    color: '#6b7280',
    paddingBottom: '10px',
    borderBottom: '1.5px solid #e5e7eb',
    textTransform: 'uppercase',
    letterSpacing: '0.5px',
    whiteSpace: 'nowrap',
  },
  td: {
    fontSize: '13px',
    color: '#374151',
    padding: '10px 0',
    paddingRight: '16px',
  },
  noClicks: {
    color: '#9ca3af',
    fontSize: '14px',
    marginTop: '12px',
    textAlign: 'center',
  },
  techNote: {
    fontSize: '12px',
    color: '#7c3aed',
    background: '#f5f3ff',
    border: '1.5px solid #ddd6fe',
    borderRadius: '8px',
    padding: '10px 16px',
    maxWidth: '700px',
    width: '100%',
    textAlign: 'center',
    boxSizing: 'border-box',
  },
}