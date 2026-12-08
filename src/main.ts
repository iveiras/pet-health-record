import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { initData } from './lib/data';
import { loadLanguage } from './lib/i18n/index.svelte';
import { startPwa } from './lib/pwa.svelte';

async function start() {
  await initData();
  await loadLanguage();
  mount(App, { target: document.getElementById('app')! });
  startPwa();
}

start();
