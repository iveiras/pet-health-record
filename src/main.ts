import './lib/driveReturn'; // first: before the router reads the address
import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { installTheme, loadAppearance } from './lib/appearance.svelte';
import { initData } from './lib/data';
import { loadLanguage } from './lib/i18n/index.svelte';
import { startPwa } from './lib/pwa.svelte';

async function start() {
  installTheme();
  await initData();
  await Promise.all([loadLanguage(), loadAppearance()]);
  mount(App, { target: document.getElementById('app')! });
  startPwa();
}

start();
