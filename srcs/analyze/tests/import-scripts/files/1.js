// importScripts charge et exécute chaque URL passée.
self.importScripts(document.location.hash.substr(1));
importScripts("/static/a.js", document.location.search.slice(1));
this.importScripts(document.location.hash.slice(1));

// Pas un chargement de script.
importScripts();
config.importScripts(document.location.hash.slice(1));
