import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { installLocalApi } from './localApi.js'
import { CurrencyProvider } from './context/CurrencyContext.jsx'
import './styles.css'

installLocalApi()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><CurrencyProvider><App /></CurrencyProvider></React.StrictMode>,
)
