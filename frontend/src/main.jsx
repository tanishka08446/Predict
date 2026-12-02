import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App.jsx'
import { installLocalApi } from './localApi.js'
import './styles.css'

installLocalApi()

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode><App /></React.StrictMode>,
)
