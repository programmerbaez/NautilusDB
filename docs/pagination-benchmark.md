# Paginación y benchmark con datos grandes

NautilusDB pagina los resultados de forma configurable (100, 500, 1000 o 5000 filas o documentos por página) y evita reenviar al cliente las filas descartadas cuando el motor lo permite.

## Cómo funciona la paginación

- **Tamaño de página:** se elige en **Ajustes → Resultados** y se guarda en `localStorage` (`nautilus.pageSize`). El valor por defecto es 500. Las pestañas abiertas conservan el tamaño con el que iniciaron su paginación; el nuevo valor se aplica a las siguientes consultas.
- **SQL (PostgreSQL, MariaDB/MySQL y SQLite):** si la consulta es una única sentencia `SELECT`, se envuelve en el servidor:

  ```sql
  SELECT * FROM (
  <consulta>
  ) AS _nautilus_page LIMIT <page_size + 1> OFFSET <page * page_size>
  ```

  El motor aplica el desplazamiento y solo transfiere como máximo `page_size + 1` filas, suficiente para saber si hay página siguiente. El detector de sentencias tiene en cuenta literales y comentarios, de modo que un `;` dentro de una cadena no impide paginar. Las consultas que empiezan por `WITH`, las que no son `SELECT` y las de varias sentencias conservan el recorrido clásico (página 0) y no se pueden paginar en páginas posteriores. Si MariaDB/MySQL rechaza la tabla derivada (por ejemplo, por columnas duplicadas en un `JOIN`), se reintenta con el recorrido clásico para no romper la consulta. En páginas mayores que 0 se mantiene la protección de solo lectura (`BEGIN READ ONLY` / `START TRANSACTION READ ONLY` en PostgreSQL y MariaDB/MySQL, `PRAGMA query_only = ON` en SQLite).
- **MongoDB:** usa `skip(page * page_size)` y `limit(page_size + 1)` en el servidor.
- **Redis:** sigue recibiendo la respuesta completa del comando de lectura y recorta la página en cliente; ahora respeta el tamaño de página configurado.
- **Aviso de límite:** cuando hay más resultados, la interfaz muestra un aviso (`role="status"`) con el número de resultados cargados y la indicación de usar **Siguiente** o cambiar el tamaño de página en **Ajustes**.
- **Consistencia:** para recorrer páginas sin duplicados ni saltos, usa un `ORDER BY` determinista (por ejemplo, una clave primaria). Sin orden explícito, el motor no garantiza el orden entre páginas, y los cambios en los datos entre una página y otra pueden desplazar filas.

## Metodología del benchmark

El ejemplo `src-tauri/examples/bench_pagination.rs` crea una tabla `bench_items(id, label, amount)` con 1 000 000 de filas y mide, para las páginas 0, 1000 y 1999 (tamaños de página de 500), dos rutas sobre la consulta `SELECT * FROM bench_items ORDER BY id`:

- **Anterior:** reproduce el comportamiento previo al cambio: ejecuta la consulta sin `LIMIT/OFFSET`, descarta en cliente `page * page_size` filas y decodifica todas las celdas recibidas hasta completar la página.
- **Nueva:** usa el driver de producción con la paginación `LIMIT/OFFSET` en servidor.

Cada ruta se calienta una vez y luego se ejecutan `BENCH_REPEAT` mediciones (se publica la mediana). En cada página se comprueba que ambas rutas devuelven exactamente los mismos identificadores y el mismo valor de `has_more`.

### Entorno de las cifras publicadas

- macOS 12.7.6 (x86_64), Intel Core i7-6700HQ @ 2.60 GHz.
- `rustc 1.100.1`, perfil `dev` (sin optimizaciones del compilador), `BENCH_REPEAT=3`.
- SQLite 3.55.0 (incluida con sqlx), PostgreSQL 19.0 y MySQL 8.0.40 en servidores locales temporales con los datos en el mismo equipo.
- Los tiempos absolutos incluyen el coste de un binario sin optimizar y de la base local; la comparación relevante es la reducción relativa entre ambas rutas.

## Resultados medidos

### SQLite

Semilla: 1 000 000 filas en 12 809.1 ms · tamaño de página: 500 · repeticiones: 3

| Página | Offset | Anterior (ms) | Nueva (ms) | Mejora |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 0 | 7.60 | 6.66 | 1.14× |
| 1000 | 500000 | 4983.41 | 26.17 | 190.43× |
| 1999 | 999500 | 9974.56 | 50.71 | 196.68× |

### PostgreSQL

Semilla: 1 000 000 filas en 7 224.1 ms · tamaño de página: 500 · repeticiones: 3

| Página | Offset | Anterior (ms) | Nueva (ms) | Mejora |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 0 | 636.38 | 4.22 | 150.83× |
| 1000 | 500000 | 1952.67 | 96.76 | 20.18× |
| 1999 | 999500 | 3291.81 | 112.35 | 29.30× |

### MySQL / MariaDB

Semilla: 1 000 000 filas en 18 610.3 ms · tamaño de página: 500 · repeticiones: 3

| Página | Offset | Anterior (ms) | Nueva (ms) | Mejora |
| ---: | ---: | ---: | ---: | ---: |
| 0 | 0 | 1632.07 | 5.48 | 297.98× |
| 1000 | 500000 | 3161.31 | 171.88 | 18.39× |
| 1999 | 999500 | 4900.61 | 353.69 | 13.86× |

En las páginas profundas, la nueva ruta sigue pagando en el servidor el coste de recorrer y ordenar las filas anteriores al `OFFSET` (por eso PostgreSQL y MySQL pasan de ~5 ms en la página 0 a ~100–350 ms en la última), pero deja de transferir y decodificar cientos de miles de filas en el cliente. SQLite es el caso más extremo porque el cliente anterior debía materializar y convertir todas las filas descartadas.

## Reproducir el benchmark

Requisitos: Rust/Cargo y, para PostgreSQL y MySQL/MariaDB, una base de datos accesible con permisos para crear y borrar la tabla `bench_items`. El ejemplo no necesita la interfaz ni el llavero.

### SQLite (sin servidor)

```sh
cargo run --manifest-path src-tauri/Cargo.toml --release --example bench_pagination -- sqlite
```

Crea una base temporal (`BENCH_SQLITE_PATH` permite indicar otra ruta) y la borra al terminar.

### PostgreSQL

Crea una base y un usuario (o usa una base existente con permisos):

```sh
createdb nautilus_bench
# o: psql -c "CREATE DATABASE nautilus_bench;"
BENCH_PG_HOST=127.0.0.1 BENCH_PG_PORT=5432 BENCH_PG_USER=postgres \
BENCH_PG_PASSWORD=bench BENCH_PG_DATABASE=nautilus_bench \
cargo run --manifest-path src-tauri/Cargo.toml --release --example bench_pagination -- postgres
```

### MySQL / MariaDB

```sh
mysql -uroot -p -e "CREATE DATABASE IF NOT EXISTS nautilus_bench; \
  CREATE USER IF NOT EXISTS 'bench'@'%' IDENTIFIED BY 'bench'; \
  GRANT ALL PRIVILEGES ON nautilus_bench.* TO 'bench'@'%';"
BENCH_MYSQL_HOST=127.0.0.1 BENCH_MYSQL_PORT=3306 BENCH_MYSQL_USER=bench \
BENCH_MYSQL_PASSWORD=bench BENCH_MYSQL_DATABASE=nautilus_bench \
cargo run --manifest-path src-tauri/Cargo.toml --release --example bench_pagination -- mysql
```

### Opciones

| Variable / argumento | Valor por defecto | Uso |
| --- | --- | --- |
| Argumento posicional o `BENCH_ENGINE` | `sqlite` | `sqlite`, `postgres`, `mysql` o `all` |
| `BENCH_ROWS` | `1000000` | Filas a sembrar (1–1 000 000) |
| `BENCH_PAGE_SIZE` | `500` | 100, 500, 1000 o 5000 |
| `BENCH_REPEAT` | `1` | Repeticiones por medición (se usa la mediana) |
| `BENCH_SQLITE_PATH` | archivo temporal | Ruta de la base SQLite del benchmark |

El resultado se imprime en Markdown; puedes redirigirlo a un archivo para adjuntarlo a un informe.

## Pruebas de consistencia

Las pruebas Rust de `src-tauri/src/drivers/sqlite.rs` y `src-tauri/src/query.rs` se ejecutan con:

```sh
cargo test --manifest-path src-tauri/Cargo.toml --lib
```

Cubren:

- Recorrido completo de 1000 filas con tamaños de página 100, 500, 1000 y 5000 en orden ascendente y descendente, comprobando que no hay duplicados, saltos ni filas faltantes y que `has_more` se apaga en la última página.
- Consultas con `;` dentro de literales y comentarios.
- Sentencias `INSERT`/`UPDATE` en página 0 y bloqueo de escrituras en páginas mayores que 0.
- Detección de tamaños de página válidos y construcción del `SELECT` envuelto.

Las pruebas de interfaz (`tests/pagination.spec.ts` y `tests/a11y.spec.ts`) comprueban que el tamaño de página se elige en **Ajustes**, persiste tras recargar, que el aviso de límite aparece y desaparece según `hasMore`, y que **Siguiente/Anterior** recorren páginas con los identificadores esperados.

## Limitaciones

- El `OFFSET` profundo sigue siendo costoso en el motor; para tablas mucho mayores o páginas muy lejanas sería necesario un cursor/clave (keyset pagination) que depende de una columna ordenada única.
- Las consultas `WITH`, las de varias sentencias y las que no son `SELECT` no se envuelven; en páginas mayores que 0 fallan con «Solo se pagina una sentencia.» cuando corresponde. Las que no son paginables solo devuelven la primera página.
- Redis no permite desplazamiento en servidor para todos sus comandos de lectura; la respuesta completa se recorta en cliente respetando el tamaño de página.
- MongoDB usa `skip/limit`; el coste de `skip` también crece con la profundidad de la página.
- Sin `ORDER BY` determinista o si los datos cambian entre páginas, pueden aparecer duplicados o saltos; la paginación no toma una instantánea entre páginas.
