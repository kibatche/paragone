// Expressions AngularJS évaluées sur une chaîne.
$scope.$eval(location.search);
$scope.$evalAsync(location.search);
scope.$apply(location.search);
$scope.$watch(location.search);
$scope.$watchCollection(location.search);
$compile(location.search);
$parse(location.search);
$interpolate(location.search);
$filter("orderBy")([], location.search);

// Une fonction n'est pas évaluée comme expression.
$scope.$watch(function () {
  return 1;
});

// Pas des points d'entrée.
$filter("limitTo")([], location.search);
$compile();
config.$eval();
