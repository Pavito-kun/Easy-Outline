![Icono de Easy Outline](icon.png)

# Easy Outline

**Plugin de Blockbench · Por Pavito · Versión 1.3.0**

Crea contornos de color sólido o degradado para cubos de modelos Generic Model, Bedrock Entity, Bedrock Block y Java Block/Item. Elige el color, el grosor y el nivel de optimización; el plugin crea la geometría y las texturas automáticamente.

## Varios contornos

Al volver a abrir Easy Outline, **Crear otro contorno** permite añadir un borde al modelo o a la selección actual. Para ver dos franjas sobre los mismos cubos, usa colores y grosores distintos. El grosor se mide desde el cubo original.

Para modificar un borde, elígelo en **Contorno** y pulsa **Aplicar**. Para eliminar solo ese borde, elige **Opciones adicionales → Quitar este contorno**.

Despliega **Dirección** para elegir uno o varios lados. Por ejemplo, **Arriba (+Y)** y **Este (+X)** extienden el borde hacia arriba y hacia el lado positivo de X por el grosor indicado. Las direcciones siguen los ejes locales de cada cubo. **Todas** restaura el contorno uniforme.

## Textura del contorno

En **Color → Degradado**, pulsa **Añadir color** por cada tono intermedio que quieras insertar entre **Arriba** y **Abajo**. Los tonos se distribuyen a distancias iguales. Puedes editar sus valores HEX, quitar un tono con **×** o invertir el orden del degradado con el botón de las flechas.

En **Opciones adicionales** encontrarás la textura y el modo de geometría. En Generic Model y Java, **Integrar el contorno en una textura existente** viene activado. Elige la **Textura de destino** y pulsa **Aplicar**. El plugin busca píxeles transparentes que ninguna cara utilice. Si necesita más espacio, amplía la textura. Desactiva la opción para generar el contorno en una textura independiente.

En Bedrock, **Usar espacio libre en la textura de Bedrock** también viene activado. El plugin busca el mismo espacio libre en todas las variantes del modelo. Si desactivas la opción, añade los colores nuevos en una franja al pie del atlas.

## Unir texturas

En el panel **Texturas**, selecciona dos o más imágenes con **Ctrl + clic** (en macOS, **Cmd + clic**). Haz clic derecho sobre cualquiera de las seleccionadas y elige **Unir texturas**. Easy Outline crea una textura llamada `atlas.png` con los píxeles de cada imagen y ajusta las UV de las caras que las usaban, incluidas las de las mallas. Los cubos que usan UV por caja pasan a UV por cara cuando es necesario para colocar sus caras en el atlas.

La operación combina las capas visibles de cada imagen. **Deshacer** restaura las texturas originales con sus capas y sus UV. La unión admite texturas estáticas con el mismo modo de renderizado. En modelos Bedrock Entity con caras, selecciona todas las variantes porque comparten las UV del modelo.

## Instalar desde URL

1. En Blockbench Desktop abre **Archivo → Plugins / Complementos → Cargar plugin desde URL**.
2. Pega la dirección directa al archivo `easy_outline.js` de este repositorio. Si los archivos de esta carpeta se subieron a la raíz de la rama `main`, la URL es:

   `https://raw.githubusercontent.com/Pavito-kun/Easy-Outline/main/easy_outline.js`

3. Abre un modelo con cubos y usa **Herramientas / Objetos → Easy Outline…**.

La dirección del repositorio (`https://github.com/Pavito-kun/Easy-Outline`) no sirve en el campo de instalación: debes usar el enlace directo anterior, que termina en `.js`. Mantén `icon.png` junto al JS para que aparezca como icono en la ficha del plugin en Blockbench Desktop.

La instalación desde URL consulta el archivo al volver a abrir Blockbench; para obtener cambios durante la sesión, usa **Recargar** en la ficha del plugin. Guarda tus modelos editables como `.bbmodel`.

## Archivos

- `easy_outline.js`: plugin instalable.
- `icon.png`: icono del plugin y de esta página.
- `README.md`: instrucciones.
- `LICENSE`: licencia MIT.
