// Sinks de navigation qui remplacent l'URL entière, avec une source contrôlable.
const target = document.location.hash.substr(1);

window.location = target;
location = target;
document.location = target;
self["location"] = target;
window.location.assign(target);
location.replace(target);
window.location.replace(document.location.search.slice(1));

// Un composant seul de l'URL courante.
location.hash = target;

// Pas des sinks de navigation.
config.location = target;
location.replace(/a/, "b");
location.assign();
location.assign(...[target]);
