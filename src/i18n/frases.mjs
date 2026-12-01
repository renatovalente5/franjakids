// As línguas do site e as frases de cada uma. SEM dependências do Node: o Worker das encomendas importa este ficheiro.
import EN from './en.mjs';
import FR from './fr.mjs';

export const LINGUAS = ['pt', 'en', 'fr'];
export const PREFIXO = { pt: '', en: '/en', fr: '/fr' };
export const HTML_LANG = { pt: 'pt-PT', en: 'en', fr: 'fr' };
export const OG_LOCALE = { pt: 'pt_PT', en: 'en_GB', fr: 'fr_FR' };
export const NOMES_LINGUAS = { pt: 'Português', en: 'English', fr: 'Français' };

const DICIONARIOS = { pt: {}, en: EN, fr: FR };

/* Qualquer coisa que não seja uma das três línguas dá o português. */
export const linguaValida = (x) => (LINGUAS.includes(x) ? x : 'pt');

/* A frase em português na língua do dicionário: sem tradução (ou vazia) fica o português; cada {nome} troca-se por vars.nome. */
export const frase = (dicionario, pt, vars = {}) => {
  const t = dicionario && typeof dicionario[pt] === 'string' && dicionario[pt] !== '' ? dicionario[pt] : pt;
  return t.replace(/\{(\w+)\}/g, (m, nome) => (Object.hasOwn(vars, nome) ? String(vars[nome]) : m));
};

export const criarFrases = (lingua) => {
  const dicionario = DICIONARIOS[linguaValida(lingua)];
  return (pt, vars) => frase(dicionario, pt, vars);
};
