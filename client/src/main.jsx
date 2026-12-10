
import ReactDOM from 'react-dom/client'
import { getWebInstrumentations, initializeFaro } from '@grafana/faro-web-sdk'
import { TracingInstrumentation } from '@grafana/faro-web-tracing'
import App from './App.jsx'
import './index.css'
import {Provider} from 'react-redux'
import {persistor, store } from './redux/store.js'
import { PersistGate } from 'redux-persist/integration/react'
import { version } from '../package.json'

const escapeRegExp = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const apiOrigins = [
  window.location.origin,
  import.meta.env.VITE_PRODUCTION_BACKEND_URL?.match(/^https?:\/\/[^/]+/)?.[0],
].filter(Boolean)

if (import.meta.env.VITE_FARO_URL) {
  initializeFaro({
    url: import.meta.env.VITE_FARO_URL,
    app: {
      name: 'rent-a-ride-web',
      namespace: 'rent-a-ride',
      version,
      environment: import.meta.env.VITE_FARO_ENVIRONMENT || 'local',
    },
    instrumentations: [
      ...getWebInstrumentations(),
      new TracingInstrumentation({
        instrumentationOptions: {
          propagateTraceHeaderCorsUrls: apiOrigins.map((origin) => new RegExp(`^${escapeRegExp(origin)}/api/`)),
        },
      }),
    ],
  })
}

ReactDOM.createRoot(document.getElementById('root')).render(
  <Provider store={store}>
    <PersistGate persistor={persistor} loading={null}>
    <App />
    </PersistGate>
  </Provider>,
)
