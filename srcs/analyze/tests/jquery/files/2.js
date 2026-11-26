// Constructeur : une chaîne qui s'ouvre sur "<" est du HTML.
$(location.hash);
$(location.hash.substring(1));
$("<b>" + location.hash + "</b>");
jQuery(location.hash);

// Pas des chaînes HTML : littéral, fonction, this, document, window.
$("#out");
$(function () {});
$(this);
$(document);
$(window);

// Pas jQuery.
jquery(location.hash);
