#!/usr/bin/env bash

bun build --compile paragone.ts --outfile ~/.local/bin/paragone

if [ $? -eq 0 ];then
    echo "Compilation terminée avec succès !"
else
    echo "Erreur de compilation"
fi

echo "Souhaitez vous exporter l'image docker paragone:latest (y/n) ?"
read -r answer

if [ "$answer" == "y" ]; then
    echo "Exportation de l'image..."
    docker build -f docker/paragone.Dockerfile -t paragone:latest . && echo "Image créée !"
fi

echo "Bye !"