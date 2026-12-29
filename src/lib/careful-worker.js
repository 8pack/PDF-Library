import { look } from '../../shared/find.js';
onmessage = ({ data: { source, flags, texts } }) => { postMessage('started'); postMessage(look(new RegExp(source, flags), texts)); };
