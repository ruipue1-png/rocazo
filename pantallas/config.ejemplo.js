/*
  Configuración de las pantallas del CRM.

  ./instalar crea solo el archivo config.js con estos dos valores. Si lo haces a mano:
  copia este archivo con el nombre config.js y completa:

    url:  la "Project URL" de tu proyecto de Supabase
          (Supabase → Project Settings → API). Ejemplo: https://abcdefghijkl.supabase.co
    anon: la llave PÚBLICA ("anon" o "publishable"). Es pública a propósito:
          lo que protege los datos es la seguridad por filas (RLS) de la base.

  NUNCA pongas aquí la llave "service_role" ni ninguna otra llave secreta.
  config.js no se sube a GitHub (está en .gitignore).

  Si config.js no existe o los valores están vacíos, las pantallas abren en modo demo.
*/
window.CRM_CONFIG = {
  url: '',
  anon: ''
};
