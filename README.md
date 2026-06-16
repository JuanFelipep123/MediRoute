# 🚑 Sistema Automatizado de Despacho Prehospitalario — Manizales, Colombia

> **Proyecto Integrador · Sistemas Inteligentes 1**  
> Ingeniería de Sistemas y Computación — Universidad de Caldas  
> Período académico Junio 2026

---

## Integrantes

| Nombre | Correo institucional |
|--------|----------------------|
| Juan Felipe Peláez | juan.pelaez20691@ucaldas.edu.co |
| Alejandro Pineda | alejandro.1701911946@ucaldas.edu.co |
| Dennis Tisalema | dennis.tisalema30646@ucaldas.edu.co |

**Docentes:** Luis Fernando Castillo O. — Jorge Alberto Jaramillo G.

---

## Tabla de contenido

1. [Descripción general del caso de uso](#1-descripción-general-del-caso-de-uso)
2. [Arquitectura técnica del sistema](#2-arquitectura-técnica-del-sistema)
   - [Flujo N8n (Nivel 1)](#21-flujo-n8n--nivel-1)
   - [Implementación LangChain (Nivel 2)](#22-implementación-langchain--nivel-2)
   - [Stack tecnológico](#23-stack-tecnológico)
3. [Análisis comparativo: N8n vs. LangChain](#3-análisis-comparativo-n8n-vs-langchain)
4. [Nivel 3 — Técnica SI1: Búsqueda Informada con A*](#4-nivel-3--técnica-si1-búsqueda-informada-con-a)
   - [Justificación de la técnica](#41-justificación-de-la-técnica)
   - [Definición formal del espacio de búsqueda](#42-definición-formal-del-espacio-de-búsqueda)
   - [Implementación](#43-implementación)
   - [Visualización del despacho](#44-visualización-del-despacho-folium)
   - [Integración en el pipeline LangChain](#45-integración-en-el-pipeline-langchain)
   - [Métricas y análisis crítico](#46-métricas-y-análisis-crítico)
5. [Estructura del repositorio](#5-estructura-del-repositorio)
6. [Instalación y ejecución](#6-instalación-y-ejecución)
7. [Uso de herramientas de IA generativa](#7-uso-de-herramientas-de-ia-generativa)
8. [Referencias](#8-referencias)

---

## 1. Descripción general del caso de uso

### Problema identificado

Los sistemas de despacho de ambulancias en ciudades intermedias colombianas como Manizales dependen en gran medida de operadores humanos que deben procesar simultáneamente la descripción verbal de la emergencia, determinar el nivel de triage, seleccionar el tipo de unidad adecuada (BLS o ALS según la Resolución 3100/2019) e identificar el recurso disponible más cercano. Este proceso, realizado bajo presión y sin estandarización algorítmica, introduce variabilidad en tiempos de respuesta que puede ser crítica en emergencias cardiovasculares, traumáticas o neurológicas.

### Solución propuesta

Se diseñó e implementó un sistema de despacho prehospitalario **completamente automatizado** que recibe un reporte ciudadano en lenguaje natural (vía API), lo procesa con un agente de IA respaldado por una base de conocimiento RAG de protocolos prehospitalarios colombianos y mundiales, y produce en segundos una decisión de despacho estructurada que incluye:

- Nivel de triage inicial (rojo / amarillo / verde).
- Tipo de unidad requerida (BLS — Soporte Vital Básico / ALS — Soporte Vital Avanzado).
- Ambulancia disponible más cercana, recuperada en tiempo real desde Supabase, con ruta óptima calculada sobre el grafo vial de Manizales mediante el algoritmo A*.
- Hospital de derivación más adecuado.
- Notificación automática por correo electrónico con resumen clínico-operativo en formato HTML.
- Registro persistente del despacho en base de datos para auditoría y seguimiento.

### Relevancia en Sistemas Inteligentes 1

El proyecto articula de forma concreta tres áreas del currículo: automatización de flujos con orquestación visual (N8n), desarrollo programático de agentes con LLMs (LangChain ≥ 0.2) y búsqueda en grafos con A* aplicada al cálculo de rutas óptimas sobre la red vial real de Manizales descargada con OSMnx. El caso de uso es real, opera sobre datos reales de la ciudad y tiene impacto directo en tiempos de respuesta de emergencias médicas.

---

## 2. Arquitectura técnica del sistema

### 2.1 Flujo N8n — Nivel 1

El flujo N8n (`Proyecto_SI1.json`) está organizado en **dos sub-flujos independientes** que comparten la misma base de datos Supabase.

#### Sub-flujo A — Ingesta RAG (ejecución manual)

Responsable de poblar la base de conocimiento vectorial con los protocolos prehospitalarios.

```
[Manual Trigger]
      │
      ▼
[Google Drive — Download file]
  (ID: Info MediRoute)
      │
      ▼
[Default Data Loader — binary / custom splitter]
      │
      ├── [Recursive Character Text Splitter]
      │       chunk_size=1000 · chunk_overlap=200
      │
      └── [Embeddings Google Gemini — gemini-embedding-2 — dim 3072]
              │
              ▼
      [Supabase Vector Store — INSERT → tabla: rag_documents]
```

#### Sub-flujo B — Despacho en tiempo real (Webhook)

Pipeline principal de clasificación y despacho activado por cada reporte ciudadano.

```
POST /emergency_report
      │
      ▼
[Webhook — POST /emergency_report]
      │
      ▼
[Verificación campos — IF]
  ┌───┴────────────────────────────────────┐
  │ campos inválidos                       │ campos válidos
  ▼                                        ▼
[Respuesta de error — 400]        [Estructurar entrada — Set]
                                           │
                                           ▼
                                  [AI Agent — AgentExecutor]
                                    │
                                    ├── LLM: Google Gemini Chat Model
                                    │       (gemini-2.5-flash, temperature=0)
                                    │
                                    ├── Memory: Postgres Chat Memory
                                    │       (tabla: emergency_chat_memory)
                                    │       (ventana: 8 mensajes por incident_id)
                                    │
                                    ├── Tool: Supabase Vector Store (retrieve-as-tool)
                                    │       (RPC: match_documents, tabla: rag_documents)
                                    │
                                    └── Parser: Structured Output Parser
                                            (11 campos: triage_level, priority_code,
                                             confidence, dispatch_unit_type, etc.)
                                           │
                                           ▼
                                  [Normalizar Decisión — Code JS]
                                   (dispatch_priority, max_response_time_minutes,
                                    search_unit_type, search_lat, search_lng)
                                           │
                              ┌────────────┴────────────┐
                              ▼                         ▼
                   [Obtener Ambulancias]      [Obtener Hospitales]
                   HTTP POST → Supabase       HTTP POST → Supabase
                   RPC: get_nearest_          RPC: get_nearest_
                        available_ambulance        available_hospital
                              │                         │
                              └────────────┬────────────┘
                                           ▼
                                      [Merge — combineByPosition]
                                           │
                                           ▼
                                  [Code in JavaScript1]
                                   (generar reporte HTML
                                    + campos finales)
                                           │
                              ┌────────────┼────────────┐
                              ▼            ▼            ▼
                     [Create a row]  [Send a message]  [Update a row]
                     dispatch_reports  Gmail HTML       ambulances
                     (Supabase)        (notificación)   status → busy
                                           │
                                           ▼
                              [Respuesta exitosa — 200]
```

#### Métricas del flujo N8n

| Métrica | Valor |
|---------|-------|
| Nodos activos totales | 25 |
| Tipo de trigger (despacho) | Webhook POST |
| Tipo de trigger (RAG) | Manual |
| Modelo LLM | gemini-2.5-flash |
| Modelo de embeddings | models/gemini-embedding-2 (dim 3072) |
| Tabla vector store | rag_documents |
| Tabla de memoria | emergency_chat_memory |
| Tabla de despacho | dispatch_reports |
| RPCs Supabase | get_nearest_available_ambulance · get_nearest_available_hospital · match_documents |
| Extensiones PostgreSQL | pgvector · cube · earthdistance |

---

### 2.2 Implementación LangChain — Nivel 2

La implementación en LangChain (≥ 0.2) replica el mismo caso de uso en dos bloques diferenciados:

#### Bloque 1 — Pipeline RAG (`Langchain_proyecto_SI1.ipynb`)

Replica el sub-flujo A de ingesta:

| Nodo N8n | Equivalente LangChain | Bloque |
|----------|-----------------------|--------|
| Manual Trigger | Ejecución de celda | — |
| Google Drive — Download file | `google-api-python-client` + `MediaIoBaseDownload` | B3 |
| Default Data Loader (binary) | `PyPDFLoader` | B4a |
| Recursive Character Text Splitter | `RecursiveCharacterTextSplitter(chunk_size=1000, chunk_overlap=200)` | B4b |
| Embeddings Google Gemini1 | `GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-2")` | B6 |
| Supabase Vector Store (INSERT) | `SupabaseVectorStore.from_documents(table_name="rag_documents")` | B6 |

#### Bloque 2 — Flujo principal de despacho (`Langchain_proyecto_SI1.ipynb`)

Replica el sub-flujo B completo. Estructura modular por bloques:

**Bloque 1 — Entrada y validación**

```python
def verificar_campos(payload: dict) -> dict:
    # Replica nodo IF: valida reportId (notEmpty), timestamp (exists),
    # location (notEmpty), description (notEmpty) con combinador AND

def estructurar_entrada(payload: dict) -> dict:
    # Replica nodo Set: construye el objeto 'incident' con
    # incident_id, reported_at, incident_text, incident_lat, incident_lng,
    # city="Manizales", country="CO", status="pending_triage"
```

**Bloque 2 — Agente de IA**

```python
# LLM — Google Gemini Chat Model
llm = ChatGoogleGenerativeAI(model="gemini-2.5-flash", temperature=0)

# ChatPromptTemplate — system message + historial + input + scratchpad
agent_prompt = ChatPromptTemplate.from_messages([
    ("system", SYSTEM_PROMPT),
    MessagesPlaceholder(variable_name="chat_history"),
    ("human", "{input}"),
    MessagesPlaceholder(variable_name="agent_scratchpad"),
])

# Tools — RAG tool sobre Supabase Vector Store
@tool
def consultar_protocolos_prehospitalarios(query: str) -> str:
    # Recupera fragmentos de protocolos usando match_documents RPC

# Memoria — Postgres Chat Memory (ventana=8, sessionId=incident_id)
class PostgresChatMessageHistory(BaseChatMessageHistory): ...

# Chain — AgentExecutor con RunnableWithMessageHistory
agent = create_tool_calling_agent(llm, tools, agent_prompt)
agent_executor = AgentExecutor(agent=agent, tools=tools, verbose=True)
agent_with_history = RunnableWithMessageHistory(agent_executor, ...)

# Output Parser — Pydantic model validado
class DispatchDecision(BaseModel):
    triage_level: Literal["red", "yellow", "green"]
    priority_code: Literal["1", "2", "3"]
    confidence: float
    requires_immediate_dispatch: bool
    dispatch_unit_type: Literal["BLS", "ALS"]
    specialty_destination_required: bool
    specialty_type: Literal["none", "trauma", "stroke", "cardiac", "burn", "pediatric"]
    # ... 4 campos adicionales
```

**Bloque 3 — Asignación de recursos**

```python
async def _get_nearest_ambulance(p_lat, p_lng, p_unit_type) -> dict:
    # HTTP POST → Supabase RPC get_nearest_available_ambulance

async def _get_nearest_hospital(p_lat, p_lng, p_unit_type) -> dict:
    # HTTP POST → Supabase RPC get_nearest_available_hospital

async def obtener_recursos(incident_normalizado) -> dict:
    # Ejecución paralela con asyncio.gather() — replica Merge combineByPosition
```

**Bloque 4 — Consolidación y cierre**

```python
def generar_reporte(incident, ambulance, hospital) -> dict:
    # Replica Code in JavaScript1: genera HTML + campos finales del despacho

def guardar_reporte(reporte) -> dict:
    # Replica Create a row → supabase.table("dispatch_reports").insert(...)

def enviar_correo(reporte) -> None:
    # Replica Send a message1 → SMTP con MIMEMultipart HTML

def actualizar_ambulancia(reporte) -> None:
    # Replica Update a row → ambulances status → "busy"
```

**Bloque adicional — Algoritmo A* sobre grafo vial real (Nivel 3)**

```python
# Descarga el grafo vial de Manizales con OSMnx
system = DispatchSystem(place="Manizales, Caldas, Colombia")
system.load_graph()   # ~5000+ nodos, aristas con velocidades y tiempos de viaje

# Selección de ambulancia y cálculo de ruta óptima
assigned = select_ambulance(ambulances, emergency)   # BLS/ALS más cercana disponible
route = astar_route(G, assigned.node, emergency_node)
stats = route_stats(G, route)   # distance_km, time_min

# Hospital más cercano con urgencias disponibles
nearest_hospital = select_nearest_hospital(hospitals, require_er=True, lat, lon)
hospital_route = astar_route(G, emergency_node, nearest_hospital.node)

# Visualización con Folium — mapa interactivo con capas
plot_dispatch(G, ambulances, emergency, assigned, route, stats,
              hospitals, nearest_hospital, hospital_route, hospital_stats)
```

---

### 2.3 Stack tecnológico

| Componente | Tecnología | Versión |
|------------|-----------|---------|
| Orquestación visual | N8n | — |
| Framework LLM | LangChain | ≥ 0.2 |
| Modelo LLM | Google Gemini | gemini-2.5-flash |
| Embeddings | Google Gemini | models/gemini-embedding-2 (dim 3072) |
| Base de datos + vector store | Supabase (PostgreSQL + pgvector) | — |
| Extensiones geo | cube · earthdistance | — |
| Grafo vial | OSMnx | — |
| Algoritmo de rutas | A* (NetworkX) | — |
| Visualización | Folium | — |
| Notificaciones | Gmail SMTP | — |
| Entorno de ejecución | Google Colab / Jupyter | — |

---

## 3. Análisis comparativo: N8n vs. LangChain

### 3.1 Tabla de equivalencias funcionales

| Función del sistema | N8n | LangChain / Python |
|---------------------|-----|--------------------|
| Entrada de datos | Webhook (POST) | FastAPI endpoint / función `verificar_campos` |
| Validación de campos | Nodo IF (condiciones visuales) | Función Python con lógica explícita |
| Normalización | Nodo Set (JSON raw) | Función `estructurar_entrada` |
| LLM backbone | Google Gemini Chat Model (nodo) | `ChatGoogleGenerativeAI` |
| Prompt del agente | Campo "text" del nodo AI Agent | `ChatPromptTemplate.from_messages` |
| Memoria conversacional | Postgres Chat Memory (nodo) | `PostgresChatMessageHistory` (clase custom) |
| RAG | Supabase Vector Store (retrieve-as-tool) | `SupabaseVectorStore` + `@tool` decorator |
| Embeddings | Embeddings Google Gemini (nodo) | `GoogleGenerativeAIEmbeddings` |
| Parseo de salida | Structured Output Parser (nodo + JSON Schema) | `PydanticOutputParser` + modelo `DispatchDecision` |
| Lógica de negocio post-IA | Nodo Code (JavaScript) | Función Python `normalizar_decision` |
| Consultas geoespaciales | HTTP Request → Supabase RPC | `httpx.AsyncClient` → mismas RPCs Supabase |
| Paralelismo de consultas | Ramas paralelas nativas del flujo | `asyncio.gather()` |
| Persistencia | Nodo Supabase (Create a row) | `supabase.table(...).insert(...)` |
| Notificaciones | Nodo Gmail | `smtplib` + `MIMEMultipart` |
| Actualización de estado | Nodo Supabase (Update a row) | `supabase.table(...).update(...)` |
| Ingesta documental | Nodo Default Data Loader | `PyPDFLoader` |
| Splitting de texto | Nodo Recursive Text Splitter | `RecursiveCharacterTextSplitter` |

### 3.2 Análisis crítico comparativo

#### Velocidad de prototipado

N8n tiene una ventaja clara en la fase inicial de diseño. La interfaz visual permite conectar nodos, cambiar parámetros y probar el flujo completo en minutos, sin necesidad de escribir código. En este proyecto, el sub-flujo de ingesta RAG (6 nodos) se configuró e hizo funcional rápido, incluyendo la integración con Supabase y Google Drive. LangChain requirió aproximadamente 3 veces más tiempo para alcanzar la misma funcionalidad, principalmente por la curva de aprendizaje y la gestión manual de credenciales y dependencias.

#### Control y flexibilidad

LangChain supera ampliamente a N8n en control fino del comportamiento del sistema. El manejo de errores es explícito y tipado (excepciones Python vs. ramas de error visuales que pueden omitirse accidentalmente), la lógica condicional compleja es más legible en código que en nodos IF anidados, y es posible instrumentar cada paso del pipeline con logging estructurado. El prompt del agente, que en N8n es un campo de texto dentro de un nodo, en LangChain se puede gestionar con control de versiones, factorizar en componentes reutilizables e inyectar dinámicamente valores calculados.

#### Capacidad de extensión

El notebook de LangChain incorporó funcionalidades que N8n no puede ofrecer directamente: descarga del grafo vial real de Manizales con OSMnx, cálculo de rutas óptimas con A* sobre ese grafo, y visualización geoespacial interactiva con Folium, todo integrado al mismo flujo de despacho. Replicar estas capacidades en N8n requeriría nodos Code con JavaScript que esencialmente reimplementarían la misma lógica Python, perdiendo la ventaja visual de la plataforma.

#### Mantenimiento y trabajo en equipo

N8n presenta un riesgo en entornos de equipo: el JSON exportado del flujo es difícil de comparar en diff (git), lo que complica la revisión de cambios y la resolución de conflictos. LangChain, al ser código Python estándar, se integra naturalmente con herramientas de control de versiones, linters, tests unitarios y pipelines de CI/CD. Para un sistema de misión crítica como el despacho de emergencias, esta diferencia es significativa.

#### Observabilidad y depuración

Depurar un fallo en N8n requiere inspeccionar manualmente la ejecución de cada nodo en la interfaz web. LangChain con `verbose=True` y herramientas como LangSmith expone la cadena de razonamiento completa del agente (chain-of-thought), los documentos recuperados por el RAG, el texto exacto enviado al LLM y la respuesta bruta antes del parseo. Para un agente clínico que debe justificar cada decisión de despacho, esta trazabilidad es indispensable.

#### Portabilidad

Un flujo N8n está ligado a la plataforma N8n y requiere una instancia activa (self-hosted o cloud) para ejecutarse. La implementación LangChain es código Python estándar que puede desplegarse en cualquier entorno: Google Colab, contenedor Docker, función Lambda, servidor FastAPI, o incluso integrarse como librería en otro sistema. Para el contexto de este proyecto (Manizales), esta portabilidad permite integrar el sistema de despacho con sistemas preexistentes de los centros reguladores de urgencias sin depender de infraestructura adicional.

### 3.3 Resumen

En este proyecto, **N8n fue el punto de partida ideal** para validar la arquitectura del sistema y demostrar la viabilidad del caso de uso en poco tiempo. **LangChain fue la herramienta correcta** para llevar el sistema a un nivel de control, extensibilidad y observabilidad adecuado para un contexto de emergencias médicas reales.

---

## 4. Nivel 3 — Técnica SI1: Búsqueda Informada con A*
 
### 4.1 Justificación de la técnica
 
El problema central del despacho prehospitalario es un problema de **camino mínimo en un grafo**: dado un punto de origen (ambulancia) y un destino (emergencia), encontrar la secuencia de calles que minimice el tiempo de llegada. Este problema tiene estructura de estado perfectamente definida, transiciones deterministas y una función objetivo continua (tiempo de viaje en segundos), lo que lo convierte en un candidato ideal para búsqueda informada.
 
Se eligió **A\*** (A-estrella) sobre las demás alternativas por tres razones concretas:
 
- **Sobre BFS / DFS**: ambos algoritmos ciegos exploran el espacio sin dirección, lo que en una red vial de ciudad con miles de nodos produce tiempos de búsqueda inaceptables para una aplicación de emergencias.
- **Sobre Dijkstra**: Dijkstra es óptimo pero no informado — expande nodos en todas las direcciones desde el origen. A\* usa la heurística para priorizar nodos que están geográficamente más cerca del destino, reduciendo los nodos expandidos sin sacrificar optimalidad (siempre que la heurística sea admisible).
- **Sobre Greedy Best-First**: es rápido pero no garantiza el camino de costo mínimo. En emergencias, un camino más corto en línea recta puede pasar por calles congestionadas o de velocidad reducida; A\* balancea el costo real acumulado con la estimación heurística.

La heurística elegida es el **tiempo mínimo de viaje en línea recta**, calculado como la distancia Haversine entre dos coordenadas GPS dividida entre la velocidad máxima de la red vial (`v_max`). Es **admisible** porque representa el menor tiempo posible para cubrir esa distancia: ningún vehículo puede llegar más rápido que viajando en línea recta a la velocidad máxima permitida en la red, por lo que `h(n)` nunca sobreestima el costo real.
 
### 4.2 Definición formal del espacio de búsqueda
 
| Elemento | Definición en este problema |
|----------|-----------------------------|
| **Estado** | Nodo del grafo vial de Manizales (intersección o punto de la red) |
| **Estado inicial** | Nodo OSMnx más cercano a las coordenadas GPS de la ambulancia asignada |
| **Estado meta** | Nodo OSMnx más cercano a las coordenadas GPS del incidente |
| **Acciones** | Transitar por una arista del grafo (un segmento de calle) hacia un nodo adyacente |
| **Costo de acción** | `travel_time` de la arista en segundos (calculado como `length / speed`) |
| **Función de costo acumulado** | `g(n)` = tiempo total de viaje desde el origen hasta el nodo `n` |
| **Heurística** | `h(n)` = distancia Haversine(n, meta) × 1000 / v_max — tiempo mínimo posible en segundos viajando en línea recta a la velocidad máxima de la red |
| **Función de evaluación** | `f(n) = g(n) + h(n)` |
| **Propiedad de la heurística** | Admisible: `h(n) ≤ h*(n)` siempre, ya que ningún vehículo puede recorrer esa distancia en menos tiempo que a velocidad máxima en línea recta |
| **Completitud** | Garantizada en grafos finitos (fallback a Dijkstra si no existe camino) |
| **Optimalidad** | Garantizada por admisibilidad de `h(n)` |
 
El grafo se descarga en tiempo de ejecución con **OSMnx** desde OpenStreetMap, y se enriquece con velocidades promedio por tipo de vía (`ox.add_edge_speeds`) y tiempos de viaje por arista (`ox.add_edge_travel_times`), usando los datos reales de la red vial de Manizales.
 
### 4.3 Implementación
 
#### Heurística: tiempo mínimo de viaje en línea recta
 
```python
def haversine_km(lat1, lon1, lat2, lon2):
    """Distancia geodésica en km entre dos puntos GPS."""
    R = 6371.0
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi       = math.radians(lat2 - lat1)
    dlam       = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2)**2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlam / 2)**2
    return 2 * R * math.atan2(math.sqrt(a), math.sqrt(1 - a))
```
 
#### Algoritmo A\* sobre el grafo vial
 
```python
def astar_route(G, origin_node, dest_node, weight="travel_time"):
    """
    Ruta óptima con A* usando tiempo mínimo de viaje en línea recta como heurística admisible.

    h(u) = haversine_km(coords_u, coords_meta) * 1000 / v_max_ms   [en segundos, misma escala que travel_time]

    v_max_ms: velocidad máxima de la red vial en m/s — calculada una sola vez sobre todas las aristas.
    Fallback: si no existe camino (grafo desconectado), usa Dijkstra.
    """
    v_max_ms = max(
        d.get("speed_kph", 50) for _, _, d in G.edges(data=True)
    ) * 1000 / 3600

    def heuristic(u, v):
        lat_u, lon_u = G.nodes[u]["y"], G.nodes[u]["x"]
        lat_v, lon_v = G.nodes[v]["y"], G.nodes[v]["x"]
        dist_m = haversine_km(lat_u, lon_u, lat_v, lon_v) * 1000
        return dist_m / v_max_ms   # segundos

    try:
        return nx.astar_path(G, origin_node, dest_node,
                             heuristic=heuristic, weight=weight)
    except nx.NetworkXNoPath:
        print("[WARN] No hay ruta A*. Usando Dijkstra como fallback.")
        return nx.shortest_path(G, origin_node, dest_node, weight=weight)
```
 
#### Cálculo de métricas de ruta
 
```python
def route_stats(G, route):
    """
    Recorre las aristas de la ruta y acumula longitud (m/km) y
    tiempo de viaje (seg/min). En multigrafos, elige la arista
    de menor travel_time entre nodos paralelos.
    """
    total_length = total_time = 0.0
    for u, v in zip(route[:-1], route[1:]):
        edge_data = G.get_edge_data(u, v)
        best_edge = min(edge_data.values(),
                        key=lambda d: d.get("travel_time", float("inf")))
        total_length += best_edge.get("length", 0)
        total_time   += best_edge.get("travel_time", 0)
    return {
        "distance_m":  round(total_length, 1),
        "distance_km": round(total_length / 1000, 2),
        "time_min":    round(total_time / 60, 1),
    }
```
 
#### Selección de ambulancia y hospital
 
A\* se invoca **dos veces** por cada despacho:
 
```
1. astar_route(G, ambulancia.node  → emergencia.node)   # ruta de respuesta
2. astar_route(G, emergencia.node  → hospital.node)      # ruta de traslado
```
 
La ambulancia candidata se pre-selecciona con Haversine (filtro rápido O(n)) antes de calcular la ruta A\*, evitando ejecutar el algoritmo sobre todas las unidades de la flota:
 
```python
def select_ambulance(ambulances, emergency):
    """Pre-selección por Haversine antes de calcular ruta A*."""
    req_rank   = CLASS_RANK[emergency.required_class]
    candidates = [a for a in ambulances
                  if a.available and CLASS_RANK[a.ambulance_class] >= req_rank]
    if not candidates:
        return None
    # Elige la más cercana en línea recta como candidata para A*
    return min(candidates,
               key=lambda a: haversine_km(a.lat, a.lon, emergency.lat, emergency.lon))
```
 
### 4.4 Visualización del despacho (Folium)
 
El resultado de cada despacho se representa en un **mapa interactivo Folium** con capas independientes toggleables:
 
| Capa | Contenido |
|------|-----------|
| Ruta ambulancia → emergencia | Polilínea azul sobre el grafo vial real |
| Ruta emergencia → hospital | Polilínea verde sobre el grafo vial real |
| Ambulancias disponibles | Marcadores amber (BLS) / coral (ALS) con popup de estado |
| Ambulancia asignada | Marcador destacado con anillo y símbolo ★ |
| Punto de emergencia | Marcador rojo SOS con círculo de radio |
| Hospitales | Marcadores verdes con popup de capacidad (UCI, urgencias, nivel) |
| Hospital más cercano | Marcador destacado con símbolo H★ y anillo |
 
El mapa incluye además un **panel de información flotante** (esquina superior izquierda) con la ambulancia asignada, distancia por vía y tiempo estimado de llegada, y el hospital de derivación con su distancia.
 
```python
# Ejemplo de uso
system = DispatchSystem(place="Manizales, Caldas, Colombia")
system.load_graph()                       # descarga grafo OSMnx (~5000+ nodos)
system.load_ambulances_from_supabase()    # 12 sectores registrados
system.load_hospitals_from_supabase()     # 8 hospitales registrados
 
# Despacho con visualización (genera mapa Folium inline en Colab/Jupyter)
result = system.dispatch(required_class=AmbulanceClass.ALS)
# result["stats"]            → {"distance_km": X, "time_min": Y, ...}
# result["hospital_stats"]   → {"distance_km": X, "time_min": Y, ...}
# result["map"]              → objeto folium.Map (guardable como .html)
```
 
### 4.5 Integración en el pipeline LangChain
 
A\* no opera de forma aislada: está integrado como la **última etapa del pipeline de despacho**, recibiendo como entrada la decisión del agente de IA y los datos recuperados de Supabase:
 
```
[AI Agent — Gemini 2.5 Flash]
        │
        │ dispatch_unit_type: "ALS" | "BLS"
        ▼
[Normalizar Decisión]
        │
        │ search_lat, search_lng, search_unit_type
        ▼
[Supabase RPC — get_nearest_available_ambulance]   ←── flota en tiempo real
[Supabase RPC — get_nearest_available_hospital]    ←── hospitales en tiempo real
        │
        │ ambulance.node, hospital.node (coordenadas GPS → nodos OSMnx)
        ▼
[A* — astar_route(G, amb.node, emergency.node)]    ←── grafo vial Manizales
[A* — astar_route(G, emergency.node, hosp.node)]
        │
        │ route_stats → distance_km, time_min
        ▼
[plot_dispatch — Folium]    +    [guardar_reporte — Supabase]
```
 
Esta integración significa que el tiempo de respuesta estimado que aparece en el correo de notificación y en el registro de Supabase es calculado sobre la **red vial real de Manizales**, no sobre una estimación lineal, lo que constituye una mejora cuantificable respecto al sistema sin A\*.
 
### 4.6 Métricas y análisis crítico
 
#### Métricas del algoritmo
 
| Métrica | Descripción | Observación |
|---------|-------------|-------------|
| **Nodos explorados** | Reducidos respecto a Dijkstra por guía heurística | A\* expande sustancialmente menos nodos en rutas urbanas con heurística de tiempo mínimo bien calibrada |
| **Costo del camino** | `travel_time` total en segundos (optimización principal) | Equivalente al resultado de Dijkstra — A\* es óptimo con heurística admisible |
| **Tiempo de ejecución** | Milisegundos por llamada tras carga del grafo | El grafo de Manizales se carga una sola vez; cada llamada A\* es sub-segundo |
| **Distancia por vía** | Reportada en km (campo `distance_km` de `route_stats`) | Siempre mayor o igual a la distancia Haversine directa (confirma admisibilidad) |
| **Tiempo estimado** | Reportado en minutos (campo `time_min` de `route_stats`) | Calculado sobre velocidades reales por tipo de vía de OSMnx |
| **Completitud** | 100% en el grafo de Manizales (grafo conexo para `network_type="drive"`) | Fallback a Dijkstra garantiza respuesta incluso en subgrafos desconectados |
 
#### Mejora cuantificable respecto al Nivel 2 (sin A\*)
 
Sin A\*, el sistema (tanto en N8n como en el Nivel 2 de LangChain) devuelve la ambulancia y el hospital identificados por las RPCs de Supabase usando `earthdistance` (distancia euclidiana aproximada), pero **no calcula la ruta real ni el tiempo de viaje por calles**. Con A\* integrado, el sistema produce adicionalmente:
 
- Distancia exacta de la ruta (km) sobre la red vial real.
- Tiempo estimado de llegada (minutos) basado en velocidades reales por tipo de vía.
- Ruta geoespacial completa (lista de nodos) para visualización y auditoría.
- Mapa interactivo de despacho exportable como HTML.

#### Limitaciones identificadas
 
- El grafo OSMnx se descarga en cada nueva sesión de Colab (~15–30 segundos); en producción debería persistirse en disco o cargarse desde un servidor de tiles propio.
- Las velocidades por tipo de vía son promedios estadísticos de OSMnx, no datos de tráfico en tiempo real. En horario pico, el tiempo estimado puede subestimar el tiempo real de llegada.
- A\* asume que todas las aristas del grafo son transitables en cualquier dirección permitida; restricciones dinámicas (vías cerradas, obras) no se reflejan en el grafo descargado.

#### Propuesta de mejora futura
 
Integrar una API de tráfico en tiempo real (Google Maps Platform, HERE, o TomTom) para actualizar dinámicamente los pesos `travel_time` de las aristas antes de cada llamada A\*, convirtiendo el sistema en un despachador sensible al tráfico real de Manizales.
 
---

## 5. Estructura del repositorio

```
proyecto-despacho-prehospitalario/
│
├── README.md                          # Este documento
│
├── workflow/
│   └── Proyecto_SI1.json              # Flujo N8n exportado (26 nodos)
│
├── notebooks/
│   └── Langchain_proyecto_SI1.ipynb         # Flujo: RAG + agente + despacho + A*
│
├── requirements.txt                   # Dependencias Python
│
└── docs/
    └── Info MediRoute.docx   # Base de conocimiento RAG
```

---

## 6. Instalación y ejecución

### Requisitos previos

- Python ≥ 3.10
- Cuenta en Google AI Studio (API Key para Gemini)
- Proyecto Supabase activo con las tablas y RPCs configuradas (ver SQL en el notebook)
- Cuenta Gmail con contraseña de aplicación habilitada

### Instalación de dependencias

```bash
pip install -r requirements.txt
```

**`requirements.txt`**

```
# Core LangChain
langchain==0.3.27
langchain-core==0.3.79
langchain-community==0.3.31
langchain-google-genai==2.1.12
langchain-text-splitters==0.3.9

# Base de datos y vector store
supabase==1.0.1
psycopg2-binary

# Google APIs (RAG — descarga desde Drive)
google-auth>=2.0
google-api-python-client>=2.0

# Parseo de documentos
pypdf
python-docx>=1.0

# Grafo vial y ruteo (Nivel 3)
osmnx>=1.9
networkx>=3.0
folium>=0.16

# HTTP y servidor webhook
httpx>=0.27
requests
fastapi>=0.110
uvicorn>=0.29
pyngrok>=7.0

# Utilidades
nest_asyncio>=1.6
pydantic>=2.0
```

### Variables de entorno requeridas

```bash
export GOOGLE_API_KEY="..."
export SUPABASE_URL="https://xnfadzhcyzxzgwravnip.supabase.co"
export SUPABASE_KEY="..."           # clave anon (no service_role)
export SUPABASE_DB_CONNECTION="postgresql://..."
export GMAIL_SENDER="cuenta@gmail.com"
export GMAIL_PASSWORD="xxxx xxxx xxxx xxxx"   # contraseña de aplicación
```

### Ejecución

**1. Poblar la base de conocimiento RAG** (solo la primera vez):

Abrir y ejecutar todas las celdas del bloque A `notebooks/Langchain_proyecto_SI1.ipynb`.

**2. Ejecutar el flujo de despacho**:

Abrir y ejecutar todas las celdas del bloque B `notebooks/Langchain_proyecto_SI1.ipynb`.

**3. Hacer un reporte** (con el servidor Flask/FastAPI activo):

Mediante la aplicación compilada presentada, también es posible con una estructura similar con la url de producción:

```bash
curl -X POST https://project-sw3.app.n8n.cloud/webhook/emergency_report \
  -H "Content-Type: application/json" \
  -d '{
    "reportId": "REP-20260615-1001",
    "timestamp": "2026-06-15T10:30:00Z",
    "location": {
      "address": "Cra 23 #65-12, Manizales, Caldas",
      "latitude": 5.0689,
      "longitude": -75.5174
    },
    "description": "Paciente masculino de 58 años, dolor torácico irradiado al brazo izquierdo, diaforesis, antecedente de hipertensión arterial."
  }'
```

---

## 7. Uso de herramientas de IA generativa

De acuerdo con la política de integridad académica del proyecto, el equipo declara de forma honesta el uso de herramientas de IA generativa durante el desarrollo:

### Partes asistidas por IA (Claude — Anthropic)

| Componente | Tipo de asistencia | Adaptación realizada por el equipo |
|------------|--------------------|------------------------------------|
| Base de conocimiento RAG (`Info MediRoute.docx`) | Generación del documento fuente estructurado en 8 módulos semánticos, con contenido basado en la Resolución 3100/2019, lineamientos BLS/ALS, y recursos hospitalarios de Manizales | Verificación de coordenadas de los 12 sectores de ambulancias y 7 hospitales contra fuentes oficiales; validación clínica de los criterios de triage |
| SQL de tablas y RPCs Supabase | Generación del DDL para `rag_documents`, `ambulances`, `hospitals`, `dispatch_reports`, `emergency_chat_memory`, funciones `match_documents`, `get_nearest_available_ambulance` y `get_nearest_available_hospital` con extensiones `cube` y `earthdistance` | Depuración de un error de scope de alias en la función de hospitales; ajuste de las dimensiones de embedding de 1536 a 3072 para el modelo gemini-embedding-2 |
| Notebooks de LangChain | Soporte en la estructuración de los bloques, equivalencias N8n → LangChain, clase `PostgresChatMessageHistory`, función `astar_route`, clase `DispatchSystem` y función `plot_dispatch` con Folium | Integración de todos los bloques en el flujo orquestado `despachar_emergencia`; ajuste de las llamadas async con `nest_asyncio` para compatibilidad con Google Colab; corrección de imports y versiones de paquetes |
| System prompt del agente | Borrador del `SYSTEM_PROMPT` clínico-operativo | Revisión y ajuste del tono y nivel de conservadurismo clínico; adición de instrucciones explícitas sobre prioridad del RAG sobre el conocimiento paramétrico |
| Este README | Generación completa basada en el análisis de los archivos del proyecto | Revisión de exactitud técnica y validación de todos los valores contra el JSON del flujo y el notebook |

### Partes desarrolladas íntegramente por el equipo

- Idea inicial proveniente de una necesidad real.
- Diseño de la arquitectura general del sistema y decisiones de integración entre los servicios.
- Configuración de credenciales, proyecto Supabase y entorno N8n.
- Construcción y prueba del flujo N8n nodo a nodo (verificación de conexiones, parámetros reales, pruebas con datos reales de Manizales).
- Verificación y depuración de coordenadas GPS para ambulancias y hospitales de Manizales.
- Pruebas end-to-end con reportes de emergencia reales (incluyendo el caso de prueba cardiovascular documentado).
- Todas las demostraciones en vivo y respuestas en la sesión de Q&A.

El equipo comprende y puede explicar en detalle cada componente del sistema, incluyendo las decisiones de diseño, las limitaciones actuales y las posibilidades de mejora.

---

## 8. Referencias

- N8n Documentation. https://docs.n8n.io
- LangChain Python Docs. https://python.langchain.com/docs/
- Supabase Docs — pgvector. https://supabase.com/docs/guides/ai/vector-columns
- OSMnx Documentation. https://osmnx.readthedocs.io
- Ministerio de Salud y Protección Social de Colombia. Resolución 3100 de 2019 — Habilitación de servicios de salud.
- Russell, S. & Norvig, P. (2022). *Artificial Intelligence: A Modern Approach*, 4.ª ed. Pearson.
- Hart, P., Nilsson, N. & Raphael, B. (1968). A formal basis for the heuristic determination of minimum cost paths. *IEEE Trans. Systems Science and Cybernetics*, 4(2), 100–107.
- Google AI Studio — Gemini API. https://aistudio.google.com
- Folium Documentation. https://python-visualization.github.io/folium/

---

> Universidad de Caldas · Facultad de IA e Ingenierías · Departamento de Sistemas e Informática · Manizales · 2026
