#!/bin/bash
# ListPack en Linux: la añade al menú de apps, en su propia ventana, con el navegador que ya tengas.
#   bash ListPack-linux.sh              instalar
#   bash ListPack-linux.sh desinstalar
set -e
URL=https://listpack.vercel.app/app.html
DATOS=${XDG_DATA_HOME:-$HOME/.local/share}
ACCESO=$DATOS/applications/listpack-misapps.desktop
ICONO=$DATOS/icons/hicolor/512x512/apps/listpack-misapps.png

if [ "$1" = desinstalar ]; then
  rm -f "$ACCESO" "$ICONO"
  echo "ListPack desinstalada. Tus datos siguen en el navegador."
  exit
fi

# Chrome y sus parientes abren una web en su propia ventana; Firefox no sabe.
orden=
for b in google-chrome-stable google-chrome chromium chromium-browser brave-browser brave microsoft-edge-stable vivaldi-stable; do
  if command -v "$b" > /dev/null; then orden=$b; break; fi
done
if [ -z "$orden" ] && command -v flatpak > /dev/null; then
  for b in com.google.Chrome org.chromium.Chromium com.brave.Browser com.microsoft.Edge; do
    if flatpak info "$b" > /dev/null 2>&1; then orden="flatpak run $b"; break; fi
  done
fi
if [ -n "$orden" ]; then
  orden="$orden --app=$URL"
else
  orden="xdg-open $URL"
  echo "No hay ningún navegador de la familia de Chrome: se abrirá como una pestaña del que tengas."
fi

mkdir -p "$(dirname "$ACCESO")" "$(dirname "$ICONO")"
curl -fsSL --proto =https -o "$ICONO" https://listpack.vercel.app/icons/icon-512.png
cat > "$ACCESO" <<FIN
[Desktop Entry]
Type=Application
Name=ListPack
Comment=Listas de material de montaña por peso
Exec=$orden
Icon=listpack-misapps
Categories=Utility;
Terminal=false
FIN
echo "ListPack ya sale en el menú de apps."
