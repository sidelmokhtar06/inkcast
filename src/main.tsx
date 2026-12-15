import { render } from 'preact';
import './styles.css';
import { App } from './App';
import { initLang } from './i18n';

initLang(); // set lang + dir on <html> before anything is drawn, so Arabic never flashes LTR
render(<App />, document.getElementById('app')!);
