// Service AngularJS.
$location.url(document.location.hash.substr(1));
$location.path(document.location.hash.substr(1));

// Lecteurs, sans argument.
const current = $location.url();
const pathname = $location.path();
