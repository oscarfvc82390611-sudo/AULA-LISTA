import type {
  ActivityConfig,
  ClassContent,
  DifficultyLevel,
  EducationalDiagram,
  EvaluationContent,
  LearningGuideContent,
  MaterialContent,
  ModuleType,
  PresentationContent,
  WorkshopContent,
} from '../types';

type DisciplineDomain = 'technical' | 'forensic' | 'sst' | 'stem' | 'business' | 'humanities';

interface DomainProfile {
  domain: DisciplineDomain;
  focusLabel: string;
  methodology: string;
  practicalContext: string;
  materials: string[];
  evaluationFocus: string;
  keyChecklist: string[];
}

function normalizeText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function detectDomain(subject: string): DomainProfile {
  const s = normalizeText(subject);

  if (
    s.includes('criminalist') ||
    s.includes('forens') ||
    s.includes('judicial') ||
    s.includes('derecho') ||
    s.includes('criminolog')
  ) {
    return {
      domain: 'forensic',
      focusLabel: 'protocolo técnico-pericial y rigor probatorio',
      methodology: 'análisis de caso técnico, trazabilidad documental y aplicación de protocolos oficiales',
      practicalContext: 'escenarios reales de actuación pericial, fijación y documentación de hallazgos',
      materials: [
        'Guía impresa de protocolos y formatos de registro técnico',
        'Estudio de caso estructurado con evidencias simuladas',
        'Lista de verificación de cadena de custodia y trazabilidad',
        'Tablero o proyector para revisión colectiva de hallazgos',
      ],
      evaluationFocus: 'rigor procedimental, integridad documental y sustento técnico-normativo',
      keyChecklist: [
        'Identificación y preservación inicial del escenario o evidencia',
        'Registro sistemático y trazabilidad documental paso a paso',
        'Análisis técnico fundamentado sin sesgos ni omisiones',
        'Presentación clara de conclusiones e informe pericial',
      ],
    };
  }

  if (
    s.includes('seguridad y salud') ||
    s.includes('sst') ||
    s.includes('salud ocupacional') ||
    s.includes('primeros auxilios') ||
    s.includes('enfermer') ||
    s.includes('riesgo')
  ) {
    return {
      domain: 'sst',
      focusLabel: 'prevención de riesgos, normatividad y control operativo',
      methodology: 'identificación de peligros, valoración de riesgos y aplicación de jerarquía de controles',
      practicalContext: 'ambientes laborales y escolares reales con evaluación de condiciones seguras',
      materials: [
        'Matriz base de identificación de peligros y evaluación de riesgos',
        'Fichas de normatividad vigente y señalización preventiva',
        'Lista de chequeo de elementos de protección personal (EPP)',
        'Casos breves de incidentes para análisis preventivo',
      ],
      evaluationFocus: 'detección oportuna de riesgos, selección de controles y cumplimiento normativo',
      keyChecklist: [
        'Identificación de peligros y factores de riesgo en el entorno',
        'Aplicación de la jerarquía de controles preventivos y correctivos',
        'Verificación de normas, señalización y uso adecuado de EPP',
        'Plan de respuesta y mejora continua en el puesto de trabajo',
      ],
    };
  }

  if (
    s.includes('mecan') ||
    s.includes('electri') ||
    s.includes('electron') ||
    s.includes('informatic') ||
    s.includes('tecnolog') ||
    s.includes('formacion tecnica') ||
    s.includes('soldad') ||
    s.includes('automot') ||
    s.includes('refriger') ||
    s.includes('industrial') ||
    s.includes('carpinter') ||
    s.includes('construc') ||
    s.includes('robot') ||
    s.includes('programac')
  ) {
    return {
      domain: 'technical',
      focusLabel: 'procedimiento técnico, diagnóstico y práctica de taller',
      methodology: 'demostración guiada, diagnóstico paso a paso y ejecución segura bajo estándar técnico',
      practicalContext: 'situaciones reales de taller, mantenimiento, montaje o diagnóstico operativo',
      materials: [
        'Ficha técnica y diagrama esquemático del sistema o proceso',
        'Herramientas, instrumentos de medición o simulador de práctica',
        'Elementos de protección personal (EPP) y normas de seguridad del taller',
        'Lista de chequeo de inspección y control de calidad',
      ],
      evaluationFocus: 'precisión técnica, diagnóstico fundamentado, seguridad operativa y verificación final',
      keyChecklist: [
        'Verificación previa de seguridad, herramientas y especificaciones',
        'Ejecución ordenada del procedimiento técnico estándar',
        'Diagnóstico de fallas frecuentes y medición de parámetros clave',
        'Prueba funcional, orden del puesto de trabajo y reporte técnico',
      ],
    };
  }

  if (
    s.includes('matemat') ||
    s.includes('fisica') ||
    s.includes('quimica') ||
    s.includes('biolog') ||
    s.includes('ciencias naturales') ||
    s.includes('estadist') ||
    s.includes('calculo') ||
    s.includes('geometr')
  ) {
    return {
      domain: 'stem',
      focusLabel: 'razonamiento lógico-científico y resolución estructurada de problemas',
      methodology: 'indagación guiada, modelación conceptual y verificación paso a paso de resultados',
      practicalContext: 'fenómenos observables y problemas cotidianos del entorno estudiantil',
      materials: [
        'Guía de conceptos, fórmulas o principios fundamentales',
        'Hoja de ejercicios graduados y tabla de apoyo',
        'Tablero, marcadores y calculadora o material de laboratorio básico',
        'Rúbrica de verificación procedimental',
      ],
      evaluationFocus: 'comprensión conceptual, procedimiento ordenado, interpretación y verificación de resultados',
      keyChecklist: [
        'Lectura comprensiva de datos, variables y condiciones del problema',
        'Selección del principio, ley o estrategia matemática/científica adecuada',
        'Desarrollo paso a paso con notación y unidades correctas',
        'Comprobación crítica de la coherencia del resultado obtenido',
      ],
    };
  }

  if (
    s.includes('contabil') ||
    s.includes('administra') ||
    s.includes('emprendim') ||
    s.includes('econom') ||
    s.includes('finanz') ||
    s.includes('mercadeo') ||
    s.includes('logistica') ||
    s.includes('gestion')
  ) {
    return {
      domain: 'business',
      focusLabel: 'análisis de gestión, toma de decisiones y aplicación organizacional',
      methodology: 'estudio de caso práctico, análisis de indicadores y diseño de propuestas viables',
      practicalContext: 'emprendimientos, empresas locales y escenarios de gestión administrativa real',
      materials: [
        'Plantilla de caso práctico y formato de registro o matriz',
        'Indicadores de referencia y guía de criterios de decisión',
        'Calculadora u hoja de cálculo de apoyo',
        'Rúbrica de evaluación de viabilidad y sustento técnico',
      ],
      evaluationFocus: 'claridad analítica, precisión numérica/organizacional y viabilidad de la propuesta',
      keyChecklist: [
        'Diagnóstico inicial de la situación organizacional o financiera',
        'Organización correcta de datos, registros o variables clave',
        'Análisis comparativo de alternativas y riesgos',
        'Formulación de recomendaciones accionables y medibles',
      ],
    };
  }

  return {
    domain: 'humanities',
    focusLabel: 'comprensión profunda, pensamiento crítico y producción comunicativa',
    methodology: 'aprendizaje activo, diálogo guiado, análisis contextual y aplicación práctica',
    practicalContext: 'situaciones cercanas a la realidad social, cultural y académica del grupo',
    materials: [
      'Lectura base o recurso detonante impreso/proyectado',
      'Guía de preguntas orientadoras y organizador gráfico',
      'Cuaderno de trabajo, marcadores o fichas para trabajo grupal',
      'Instrumento de retroalimentación y cierre reflexivo',
    ],
    evaluationFocus: 'comprensión del tema, coherencia argumentativa, uso de vocabulario disciplinar y aplicación',
    keyChecklist: [
      'Identificación de ideas principales y conceptos clave del tema',
      'Relación crítica con ejemplos reales del contexto del estudiante',
      'Expresión clara, ordenada y con vocabulario propio del área',
      'Síntesis reflexiva y transferencia a nuevas situaciones',
    ],
  };
}

function parseMinutes(duration: string): number {
  const clean = duration.toLowerCase();
  const hourMatch = clean.match(/(\d+(?:[.,]\d+)?)\s*hora/);
  if (hourMatch) {
    return Math.max(30, Math.round(Number(hourMatch[1].replace(',', '.')) * 60));
  }
  const minMatch = clean.match(/(\d+)\s*min/);
  if (minMatch) {
    return Math.max(20, Number(minMatch[1]));
  }
  return 60;
}

function getBloomVerbs(difficulty: DifficultyLevel): [string, string, string, string] {
  if (difficulty === 'Básica') {
    return ['Identificar', 'Describir', 'Aplicar de forma guiada', 'Reconocer'];
  }
  if (difficulty === 'Avanzada') {
    return ['Analizar críticamente', 'Evaluar', 'Diseñar soluciones sobre', 'Sustentar técnicamente'];
  }
  return ['Comprender', 'Aplicar', 'Analizar', 'Resolver situaciones relacionadas con'];
}

function getGroupModality(studentCount: number): { main: string; collaborative: string } {
  if (studentCount <= 1) {
    return { main: 'Sesión individual personalizada', collaborative: 'Práctica guiada 1 a 1 con el docente' };
  }
  if (studentCount <= 8) {
    return { main: 'Mesa redonda guiada', collaborative: 'Trabajo en parejas o grupo focal' };
  }
  if (studentCount <= 25) {
    return { main: 'Exposición interactiva', collaborative: 'Equipos de 3 a 4 estudiantes' };
  }
  return {
    main: 'Plenaria participativa estructurada',
    collaborative: 'Equipos colaborativos de 4 a 5 estudiantes con roles definidos',
  };
}

function buildDiagram(subject: string, topic: string, profile: DomainProfile): EducationalDiagram {
  return {
    title: `${topic.slice(0, 58)}`,
    subtitle: `${subject} · Secuencia didáctica estructurada`,
    nodes: [
      {
        label: '1. Contexto inicial',
        detail: `Activación de saberes previos y relevancia de ${topic} en ${subject}.`,
      },
      {
        label: '2. Fundamentos clave',
        detail: `Conceptos esenciales y terminología disciplinar de ${profile.focusLabel}.`,
      },
      {
        label: '3. Procedimiento',
        detail: profile.keyChecklist[1],
      },
      {
        label: '4. Aplicación práctica',
        detail: `Resolución de casos y ejercicios en ${profile.practicalContext}.`,
      },
      {
        label: '5. Verificación y cierre',
        detail: `Retroalimentación basada en ${profile.evaluationFocus}.`,
      },
    ],
  };
}

function buildClassTemplate(config: ActivityConfig, profile: DomainProfile): ClassContent {
  const { subject, topic, level, studentAge, studentCount, duration, difficulty, learningObjective, extraInstructions } = config;
  const totalMin = parseMinutes(duration);
  const introMin = Math.max(8, Math.round(totalMin * 0.15));
  const practiceMin = Math.max(15, Math.round(totalMin * 0.35));
  const closeMin = Math.max(8, Math.round(totalMin * 0.15));
  const verbs = getBloomVerbs(difficulty);
  const modality = getGroupModality(studentCount);
  const objectiveText =
    learningObjective.trim() ||
    `${verbs[1]} y ${verbs[2].toLowerCase()} los fundamentos de ${topic} en el área de ${subject} con nivel de dificultad ${difficulty.toLowerCase()}.`;

  const extraNote = extraInstructions.trim()
    ? ` Consideración del docente incorporada: ${extraInstructions.trim()}`
    : '';

  return {
    title: `Clase de ${subject}: ${topic}`,
    summary: `Plan de sesión estructurado para ${level} (${studentCount} estudiante${studentCount === 1 ? '' : 's'}, edad ${studentAge || 'acorde al nivel'}), orientado a ${profile.focusLabel} en torno a "${topic}". Plantilla lista para dictar o personalizar.${extraNote}`,
    estimatedDuration: duration,
    objectives: [
      objectiveText,
      `${verbs[0]} los conceptos, criterios y terminología técnica esenciales de ${topic} dentro de ${subject}.`,
      `${verbs[3]} casos prácticos vinculados a ${topic} aplicando ${profile.methodology}.`,
      `Evidenciar dominio del tema mediante una actividad práctica evaluable bajo ${profile.evaluationFocus}.`,
    ],
    introduction: `Inicie la sesión presentando una pregunta detonante o situación cotidiana vinculada a "${topic}" en el campo de ${subject}. Explore brevemente qué saben los estudiantes (${level}) y conecte sus respuestas con la importancia práctica de ${profile.focusLabel}. Explique la meta de la sesión y los criterios de desempeño esperados.${extraNote}`,
    explanations: [
      {
        heading: `Fundamentos conceptuales de ${topic}`,
        explanation: `Presente la definición clara y el alcance de "${topic}" en ${subject}, destacando su función dentro del currículo de ${level}. Utilice un lenguaje preciso pero accesible para estudiantes de ${studentAge || 'este nivel'}, diferenciando los conceptos centrales de los errores más frecuentes.`,
        keyPoints: [
          `Definición operativa y propósito de ${topic} en ${subject}.`,
          profile.keyChecklist[0],
          `Relación directa con los aprendizajes previos del grupo.`,
        ],
      },
      {
        heading: `Estructura, componentes y procedimiento paso a paso`,
        explanation: `Desglose los elementos, etapas o reglas que rigen "${topic}". Modele en el tablero o mediante demostración guiada la secuencia recomendada (${profile.methodology}), verificando comprensión con preguntas cortas de chequeo antes de pasar a la práctica.`,
        keyPoints: [
          profile.keyChecklist[1],
          profile.keyChecklist[2],
          `Criterios de calidad y verificación durante la ejecución.`,
        ],
      },
      {
        heading: `Aplicación en contexto real y errores a evitar`,
        explanation: `Conecte "${topic}" con ${profile.practicalContext}. Analice junto al grupo al menos dos errores típicos que suelen presentarse al aplicar este contenido en ${subject} y cómo prevenirlos o corregirlos a tiempo.`,
        keyPoints: [
          `Transferencia de ${topic} a escenarios reales de ${subject}.`,
          profile.keyChecklist[3],
          `Estrategia de autoverificación para el estudiante.`,
        ],
      },
    ],
    examples: [
      {
        title: `Ejemplo guiado 1 · Aplicación base de ${topic}`,
        scenario: `Situación inicial planteada por el docente en ${subject} donde se requiere aplicar los fundamentos de "${topic}" en un caso controlado de nivel ${difficulty.toLowerCase()}.`,
        walkthrough: `Paso 1: Identifique los datos o condiciones iniciales del caso. Paso 2: Aplique el criterio o procedimiento principal de ${topic}. Paso 3: Verifique el resultado junto a los estudiantes destacando por qué cumple con ${profile.evaluationFocus}.`,
      },
      {
        title: `Ejemplo guiado 2 · Análisis y corrección de un caso práctico`,
        scenario: `Escenario tomado de ${profile.practicalContext} en el que existe un error frecuente o una decisión por tomar respecto a "${topic}".`,
        walkthrough: `Paso 1: Detecte la falla u omisión con participación del grupo. Paso 2: Compare la alternativa incorrecta frente al estándar de ${subject}. Paso 3: Documente la solución correcta y la lección clave para el taller posterior.`,
      },
    ],
    activities: [
      {
        name: 'Activación y exploración diagnóstica',
        duration: `${introMin} minutos`,
        modality: modality.main,
        instructions: `Plantear 2 preguntas breves sobre "${topic}" para recoger saberes previos, registrar ideas clave en el tablero y alinear el vocabulario técnico de ${subject}.`,
      },
      {
        name: `Práctica guiada sobre ${topic}`,
        duration: `${practiceMin} minutos`,
        modality: modality.collaborative,
        instructions: `Entregar un reto práctico contextualizado en ${subject} donde los estudiantes apliquen la secuencia explicada (${profile.methodology}). El docente acompaña, aclara dudas y verifica avances con la lista de chequeo.`,
      },
      {
        name: 'Socialización, retroalimentación y cierre',
        duration: `${closeMin} minutos`,
        modality: modality.main,
        instructions: `Cada grupo o estudiante comparte un hallazgo principal o solución obtenida. El docente cierra resumiendo los 3 puntos imprescindibles de "${topic}" y asigna una breve reflexión o actividad de refuerzo.`,
      },
    ],
    materialsNeeded: profile.materials,
    conclusion: `Cierre reforzando el objetivo logrado: los estudiantes cuentan ahora con una base estructurada sobre "${topic}" en ${subject} para avanzar hacia talleres prácticos o evaluaciones. Recuerde guardar o adaptar las preguntas específicas de su grupo directamente en el editor.`,
    diagram: buildDiagram(subject, topic, profile),
  };
}

function buildWorkshopTemplate(config: ActivityConfig, profile: DomainProfile): WorkshopContent {
  const { subject, topic, level, studentCount, duration, difficulty, learningObjective, extraInstructions } = config;
  const verbs = getBloomVerbs(difficulty);
  const extraNote = extraInstructions.trim()
    ? ` Nota del docente: ${extraInstructions.trim()}`
    : '';

  return {
    title: `Taller Práctico de ${subject}: ${topic}`,
    introduction: `Este taller está diseñado para estudiantes de ${level} (${studentCount} participante${studentCount === 1 ? '' : 's'}) con dificultad ${difficulty.toLowerCase()}. Su propósito es fortalecer ${profile.focusLabel} aplicando "${topic}" mediante ejercicios progresivos listos para imprimir o editar.${extraNote}`,
    generalInstructions: [
      `Lee cuidadosamente cada enunciado antes de responder y utiliza vocabulario propio de ${subject}.`,
      `Trabaja de manera ordenada, justificando tus pasos, cálculos, argumentos o procedimientos según corresponda.`,
      `Tiempo sugerido de desarrollo: ${duration}. Administra tu tiempo para completar los 6 puntos.`,
      `Revisa tus respuestas al finalizar verificando coherencia, claridad y criterios de ${profile.evaluationFocus}.`,
      learningObjective.trim()
        ? `Meta del taller: ${learningObjective.trim()}`
        : `Meta del taller: ${verbs[1]} y ${verbs[2].toLowerCase()} "${topic}" en situaciones prácticas de ${subject}.`,
    ],
    estimatedDuration: duration,
    exercises: [
      {
        number: 1,
        category: 'Comprensión conceptual',
        prompt: `Define con tus propias palabras qué es "${topic}" dentro de ${subject} y explica por qué resulta fundamental en ${profile.practicalContext}.`,
        responseLines: 4,
        points: 15,
      },
      {
        number: 2,
        category: 'Identificación de elementos clave',
        prompt: `Enumera y describe brevemente al menos tres componentes, principios o etapas esenciales que intervienen en "${topic}" (${profile.keyChecklist[0]}).`,
        responseLines: 4,
        points: 15,
      },
      {
        number: 3,
        category: 'Procedimiento paso a paso',
        prompt: `Describe la secuencia ordenada que debe seguirse para abordar correctamente un ejercicio o intervención relacionada con "${topic}" en ${subject}.`,
        responseLines: 5,
        points: 15,
      },
      {
        number: 4,
        category: 'Análisis de caso práctico',
        prompt: `Analiza una situación real de ${profile.practicalContext} vinculada a "${topic}": señala qué variables o factores críticos deben verificarse primero y justifica tu respuesta.`,
        responseLines: 5,
        points: 20,
      },
      {
        number: 5,
        category: 'Detección y corrección de errores',
        prompt: `Menciona dos errores frecuentes que suelen cometerse al aplicar "${topic}" en ${subject} y explica cómo prevenirlos o corregirlos adecuadamente.`,
        responseLines: 4,
        points: 15,
      },
      {
        number: 6,
        category: 'Aplicación y síntesis',
        prompt: `Propón un ejemplo completo o mini-proyecto aplicado de "${topic}" adaptado a tu entorno, indicando objetivo, pasos principales y criterio de verificación final.`,
        responseLines: 6,
        points: 20,
      },
    ],
    rubric: [
      {
        criterion: `Dominio conceptual de ${topic}`,
        excellent: `Explica con precisión técnica y vocabulario propio de ${subject} todos los conceptos del tema.`,
        good: `Comprende las ideas principales de ${topic} con ligeras imprecisiones terminológicas.`,
        needsWork: `Presenta confusión en los conceptos básicos y requiere refuerzo guiado.`,
      },
      {
        criterion: 'Aplicación procedimental y método',
        excellent: `Aplica paso a paso ${profile.methodology} de forma completa, ordenada y verificada.`,
        good: `Ejecuta la mayoría de pasos correctamente, aunque omite alguna verificación secundaria.`,
        needsWork: `Aplica pasos incompletos o desordenados sin sustento técnico.`,
      },
      {
        criterion: 'Análisis de casos y resolución de problemas',
        excellent: `Identifica causas, variables críticas y soluciones pertinentes en ${profile.practicalContext}.`,
        good: `Resuelve parcialmente el caso con argumentos generales.`,
        needsWork: `No logra conectar el caso planteado con los fundamentos de ${topic}.`,
      },
      {
        criterion: 'Presentación, claridad y orden',
        excellent: 'Entrega limpia, estructurada, legible y con excelente ortografía y redacción.',
        good: 'Entrega comprensible con detalles menores de organización o redacción.',
        needsWork: 'Presentación desordenada o incompleta que dificulta la lectura.',
      },
    ],
    answerKey: [
      {
        exerciseNumber: 1,
        solution: `Se espera una definición clara de "${topic}" que incluya su finalidad práctica dentro de ${subject} y su vínculo con ${profile.focusLabel}.`,
        teacherTip: 'Valore especialmente que el estudiante explique con palabras propias y no memorice sin comprensión.',
      },
      {
        exerciseNumber: 2,
        solution: `Debe identificar al menos 3 elementos o etapas coherentes con lo visto en clase (por ejemplo: ${profile.keyChecklist.slice(0, 3).join('; ')}).`,
        teacherTip: 'Puede personalizar aquí los 3 componentes exactos trabajados en su plan de aula.',
      },
      {
        exerciseNumber: 3,
        solution: `Secuencia lógica: preparación/diagnóstico inicial → ejecución ordenada del procedimiento → verificación de calidad o resultado final.`,
        teacherTip: 'Revise que exista coherencia secuencial y no se omita la fase de verificación.',
      },
      {
        exerciseNumber: 4,
        solution: `Identificación fundamentada de variables críticas del caso, explicando cómo impactan el resultado en ${subject}.`,
        teacherTip: 'En el editor puede reemplazar este caso por una situación específica de su institución o taller.',
      },
      {
        exerciseNumber: 5,
        solution: `Dos errores típicos bien justificados (omisión de pasos, falta de verificación o mala interpretación de datos) junto con su medida preventiva.`,
        teacherTip: 'Retome los errores más repetidos del grupo durante la retroalimentación en plenaria.',
      },
      {
        exerciseNumber: 6,
        solution: `Propuesta coherente y realizable que integre objetivo claro, pasos ejecutables y criterio concreto de verificación.`,
        teacherTip: 'Este punto sirve como evidencia principal de transferencia de aprendizaje.',
      },
    ],
    diagram: buildDiagram(subject, topic, profile),
  };
}

function buildEvaluationTemplate(config: ActivityConfig, profile: DomainProfile): EvaluationContent {
  const { subject, topic, level, duration, difficulty, learningObjective, extraInstructions } = config;
  const extraNote = extraInstructions.trim()
    ? ` Indicaciones adicionales: ${extraInstructions.trim()}`
    : '';

  return {
    title: `Evaluación de ${subject}: ${topic}`,
    instructions: `Evaluación estructurada para ${level} (dificultad ${difficulty.toLowerCase()}, duración sugerida: ${duration}). Lea cada sección con atención, responda de manera individual y justifique sus respuestas abiertas con vocabulario técnico de ${subject}. Puntaje total: 100 puntos.${extraNote}`,
    totalPoints: 100,
    estimatedDuration: duration,
    multipleChoice: [
      {
        number: 1,
        question: `¿Cuál es el propósito principal de estudiar y aplicar "${topic}" dentro de ${subject}?`,
        options: [
          `A) Aplicar fundamentos confiables y estructurados orientados a ${profile.focusLabel}.`,
          'B) Memorizar datos aislados sin relación con la práctica ni el contexto real.',
          'C) Omitir las fases de verificación y control para terminar más rápido.',
          'D) Reemplazar los criterios disciplinares por suposiciones sin sustento.',
        ],
        correctOption: 'A',
        explanation: `En ${subject}, "${topic}" se aborda mediante criterios rigurosos enfocados en ${profile.focusLabel}.`,
        points: 10,
      },
      {
        number: 2,
        question: `Al iniciar una actividad o análisis sobre "${topic}", ¿cuál debe ser el primer paso recomendado?`,
        options: [
          'A) Redactar conclusiones finales antes de observar los datos o condiciones.',
          `B) ${profile.keyChecklist[0]}.`,
          'C) Saltar las normas de verificación porque retrasan el procedimiento.',
          'D) Aplicar un método al azar sin revisar el objetivo planteado.',
        ],
        correctOption: 'B',
        explanation: `Toda intervención rigurosa en ${subject} inicia con la preparación y reconocimiento adecuado del contexto.`,
        points: 10,
      },
      {
        number: 3,
        question: `¿Qué práctica garantiza mayor calidad y confiabilidad al trabajar "${topic}" en ${profile.practicalContext}?`,
        options: [
          'A) Trabajar sin registro ni criterios de verificación.',
          'B) Ignorar los errores detectados durante el proceso.',
          `C) Aplicar ${profile.methodology} de forma ordenada y verificable.`,
          'D) Copiar resultados de otro contexto sin adaptarlos al caso actual.',
        ],
        correctOption: 'C',
        explanation: `Seguir ${profile.methodology} reduce errores y respalda la validez del trabajo en ${subject}.`,
        points: 10,
      },
      {
        number: 4,
        question: `Durante la revisión de resultados sobre "${topic}", ¿qué aspecto resulta prioritario verificar?`,
        options: [
          'A) Únicamente la extensión del documento sin revisar su exactitud.',
          'B) Que el procedimiento haya sido improvisado sin guía previa.',
          'C) Que no se utilice vocabulario técnico de la asignatura.',
          `D) El cumplimiento de ${profile.evaluationFocus}.`,
        ],
        correctOption: 'D',
        explanation: `La calidad en ${subject} se valida comprobando ${profile.evaluationFocus}.`,
        points: 10,
      },
    ],
    trueFalse: [
      {
        number: 1,
        statement: `En ${subject}, dominar "${topic}" requiere comprender tanto sus conceptos base como su aplicación práctica ordenada.`,
        answer: true,
        justification: 'La integración entre fundamento teórico y aplicación práctica garantiza aprendizaje significativo.',
        points: 7,
      },
      {
        number: 2,
        statement: `Al resolver una situación relacionada con "${topic}", es recomendable omitir la fase final de verificación si el resultado parece correcto a simple vista.`,
        answer: false,
        justification: `La verificación final es indispensable para cumplir con ${profile.evaluationFocus} y prevenir errores.`,
        points: 7,
      },
      {
        number: 3,
        statement: `La terminología propia de ${subject} ayuda a comunicar con precisión procedimientos, hallazgos y conclusiones sobre "${topic}".`,
        answer: true,
        justification: 'El uso riguroso del lenguaje disciplinar evita ambigüedades técnicas y mejora la calidad del trabajo.',
        points: 8,
      },
      {
        number: 4,
        statement: `Los errores detectados durante el desarrollo de "${topic}" no aportan información útil para mejorar el procedimiento.`,
        answer: false,
        justification: 'Analizar fallas frecuentes permite identificar causas raíz y fortalecer criterios preventivos.',
        points: 8,
      },
    ],
    openQuestions: [
      {
        number: 1,
        question: `Explica con precisión los fundamentos principales de "${topic}" en ${subject} y menciona un ejemplo concreto aplicado a ${profile.practicalContext}.`,
        expectedAnswer: learningObjective.trim()
          ? `Explicación estructurada acorde al objetivo: ${learningObjective.trim()}, acompañada de un ejemplo claro y contextualizado.`
          : `Definición precisa de "${topic}", mención de al menos dos elementos clave y un ejemplo real coherente con ${subject}.`,
        gradingCriteria: '5 pts definición clara · 5 pts uso correcto de terminología · 5 pts ejemplo contextualizado.',
        responseLines: 5,
        points: 15,
      },
      {
        number: 2,
        question: `Describe paso a paso cómo abordarías y verificarías un caso práctico relacionado con "${topic}" para asegurar ${profile.evaluationFocus}.`,
        expectedAnswer: `Secuencia completa: 1) ${profile.keyChecklist[0]}; 2) ${profile.keyChecklist[1]}; 3) ${profile.keyChecklist[2]}; 4) ${profile.keyChecklist[3]}.`,
        gradingCriteria: '5 pts secuencia lógica · 5 pts criterios de verificación · 5 pts claridad y pertinencia técnica.',
        responseLines: 5,
        points: 15,
      },
    ],
    diagram: buildDiagram(subject, topic, profile),
  };
}

function buildPresentationTemplate(config: ActivityConfig, profile: DomainProfile): PresentationContent {
  const { subject, topic, level, duration, difficulty, learningObjective } = config;
  const verbs = getBloomVerbs(difficulty);

  return {
    title: `${topic} · ${subject}`,
    subtitle: `Presentación estructurada para ${level} (${duration} · Dificultad ${difficulty})`,
    estimatedDuration: duration,
    slides: [
      {
        slideNumber: 1,
        title: topic,
        layout: 'portada',
        bullets: [
          `Asignatura / Especialidad: ${subject}`,
          `Nivel educativo: ${level}`,
          `Duración estimada: ${duration} · Enfoque: ${profile.focusLabel}`,
        ],
        visualSuggestion: `Portada sobria con título destacado e imagen o diagrama alusivo a ${subject}.`,
        speakerNotes: `Dé la bienvenida al grupo, presente el título "${topic}" y explique brevemente por qué este contenido es clave dentro de ${subject}.`,
      },
      {
        slideNumber: 2,
        title: 'Objetivos de la sesión',
        layout: 'objetivos',
        bullets: [
          learningObjective.trim() || `${verbs[1]} los principios fundamentales de ${topic}.`,
          `${verbs[0]} los pasos y criterios clave de ${profile.focusLabel}.`,
          `Aplicar lo aprendido en una práctica guiada contextualizada.`,
        ],
        visualSuggestion: 'Lista numerada limpia con iconos de verificación en 3 columnas.',
        speakerNotes: 'Lea los objetivos en voz alta y verifique que los estudiantes comprendan qué se espera que logren al terminar la sesión.',
      },
      {
        slideNumber: 3,
        title: `¿Qué es ${topic}? Contexto e importancia`,
        layout: 'contenido',
        bullets: [
          `Definición clara y alcance dentro de ${subject}.`,
          `Impacto directo en ${profile.practicalContext}.`,
          'Conexión con saberes previos del estudiante.',
        ],
        visualSuggestion: 'Esquema conceptual con el tema al centro y 3 ramificaciones principales.',
        speakerNotes: 'Antes de mostrar todas las viñetas, formule una pregunta breve para activar los conocimientos previos del grupo.',
      },
      {
        slideNumber: 4,
        title: 'Componentes y principios esenciales',
        layout: 'contenido',
        bullets: [
          profile.keyChecklist[0],
          profile.keyChecklist[1],
          `Terminología técnica clave de ${subject}.`,
        ],
        visualSuggestion: 'Tarjetas comparativas o diagrama de bloques numerados.',
        speakerNotes: 'Deténgase en cada componente, aclare vocabulario nuevo y confirme comprensión con ejemplos cortos.',
      },
      {
        slideNumber: 5,
        title: 'Procedimiento y criterios de verificación',
        layout: 'contenido',
        bullets: [
          `Metodología recomendada: ${profile.methodology}.`,
          profile.keyChecklist[2],
          profile.keyChecklist[3],
        ],
        visualSuggestion: 'Línea de flujo horizontal de 4 pasos con flechas claras.',
        speakerNotes: 'Enfatice el orden correcto del procedimiento y advierta sobre los errores más comunes en este paso.',
      },
      {
        slideNumber: 6,
        title: `Ejemplo práctico aplicado en ${subject}`,
        layout: 'ejemplo',
        bullets: [
          `Caso base tomado de ${profile.practicalContext}.`,
          'Desarrollo paso a paso aplicando los criterios explicados.',
          `Verificación del resultado según ${profile.evaluationFocus}.`,
        ],
        visualSuggestion: 'Pantalla dividida: a la izquierda el planteamiento del caso, a la derecha la resolución paso a paso.',
        speakerNotes: 'Resuelva el ejemplo con participación activa del grupo pidiendo a los estudiantes anticipar cada paso.',
      },
      {
        slideNumber: 7,
        title: 'Actividad práctica en el aula',
        layout: 'actividad',
        bullets: [
          `Reto práctico sobre "${topic}" adaptado a ${level}.`,
          'Trabajo guiado con revisión de criterios en tiempo real.',
          'Socialización breve de hallazgos y conclusiones.',
        ],
        visualSuggestion: 'Recuadro de reto con tiempo visible y lista de entregables.',
        speakerNotes: 'Asigne el tiempo exacto en pantalla, recorra el aula orientando a los estudiantes y recoja 2 o 3 ejemplos para socializar.',
      },
      {
        slideNumber: 8,
        title: 'Síntesis y cierre de la clase',
        layout: 'cierre',
        bullets: [
          `Resumen de las 3 ideas clave sobre "${topic}".`,
          'Pregunta final de verificación rápida para todo el grupo.',
          'Orientación para el taller o actividad de refuerzo.',
        ],
        visualSuggestion: 'Resumen en 3 tarjetas destacadas con espacio para pregunta de cierre.',
        speakerNotes: 'Cierre reforzando los aprendizajes esenciales y abriendo un espacio corto de preguntas finales.',
      },
    ],
    diagram: buildDiagram(subject, topic, profile),
  };
}

function buildLearningGuideTemplate(config: ActivityConfig, profile: DomainProfile): LearningGuideContent {
  const { subject, topic, level, duration, difficulty, learningObjective, extraInstructions } = config;
  const verbs = getBloomVerbs(difficulty);
  const extraNote = extraInstructions.trim()
    ? ` Orientación adicional del docente: ${extraInstructions.trim()}`
    : '';

  return {
    title: `Guía de Aprendizaje de ${subject}: ${topic}`,
    subtitle: `Material autónomo y guiado para ${level} · Dificultad ${difficulty}`,
    estimatedDuration: duration,
    introduction: `Bienvenido a esta guía de aprendizaje sobre "${topic}" en el área de ${subject}. Aquí encontrarás la base conceptual organizada, tablas de síntesis, ejercicios de práctica guiada y una lista de autoevaluación diseñada para fortalecer ${profile.focusLabel}.${extraNote}`,
    learningGoals: [
      learningObjective.trim() || `${verbs[1]} los conceptos y procedimientos fundamentales de ${topic} en ${subject}.`,
      `${verbs[0]} los pasos clave de ${profile.methodology}.`,
      `Aplicar "${topic}" en situaciones concretas de ${profile.practicalContext}.`,
      `Autoevaluar tu desempeño con base en ${profile.evaluationFocus}.`,
    ],
    conceptualSections: [
      {
        title: `Fundamentos y alcance de ${topic}`,
        body: `En ${subject}, el estudio de "${topic}" permite comprender cómo se articulan los principios teóricos con la práctica real en ${level}. Comprender su estructura desde el inicio facilita analizar problemas con criterio y utilizar el vocabulario disciplinar con precisión.`,
        summaryTable: {
          headers: ['Etapa clave', 'Propósito principal', 'Criterio de verificación'],
          rows: [
            ['1. Preparación', profile.keyChecklist[0], 'Condiciones y datos claros'],
            ['2. Ejecución', profile.keyChecklist[1], 'Secuencia técnica ordenada'],
            ['3. Análisis', profile.keyChecklist[2], 'Argumento o cálculo sustentado'],
            ['4. Cierre', profile.keyChecklist[3], 'Resultado validado y completo'],
          ],
        },
      },
      {
        title: `Aplicación práctica y buenas prácticas en ${subject}`,
        body: `Al llevar "${topic}" a ${profile.practicalContext}, es fundamental seguir ${profile.methodology}. Evita improvisar pasos y verifica cada resultado antes de dar por concluida la actividad.`,
        summaryTable: {
          headers: ['Buena práctica recomendada', 'Error frecuente a evitar'],
          rows: [
            ['Revisar objetivos, datos y normas antes de iniciar', 'Comenzar sin diagnosticar el caso o contexto'],
            ['Documentar y justificar cada paso del proceso', 'Entregar respuestas aisladas sin sustento'],
            ['Comprobar coherencia final con lista de chequeo', 'Omitir la revisión final por afán'],
          ],
        },
      },
    ],
    guidedPractice: [
      {
        number: 1,
        prompt: `Resume en un párrafo claro la importancia de "${topic}" dentro de ${subject} y dónde se aplica en la vida real.`,
        responseLines: 4,
      },
      {
        number: 2,
        prompt: `Completa con tus palabras los 4 pasos clave necesarios para desarrollar un ejercicio o caso de "${topic}".`,
        responseLines: 4,
      },
      {
        number: 3,
        prompt: `Plantea un caso breve propio de ${profile.practicalContext} y explica cómo aplicarías allí "${topic}".`,
        responseLines: 5,
      },
      {
        number: 4,
        prompt: `Identifica un error común al trabajar "${topic}" y redacta una recomendación práctica para prevenirlo.`,
        responseLines: 4,
      },
    ],
    selfAssessment: [
      `Comprendo con claridad qué es "${topic}" y su relación con ${subject}.`,
      `Reconozco los pasos principales de ${profile.methodology}.`,
      'Puedo aplicar este contenido en ejercicios o casos prácticos sin omitir pasos.',
      'Utilizo correctamente los términos propios de la asignatura o especialidad.',
      'Verifico mis resultados antes de entregar el trabajo final.',
    ],
    recommendedResources: [
      `Cuaderno de notas y apuntes de clase de ${subject}.`,
      `Manuales, normativas o lecturas de referencia de ${level} sobre "${topic}".`,
      'Materiales guardados en la biblioteca del docente y guías institucionales.',
    ],
    diagram: buildDiagram(subject, topic, profile),
  };
}

/**
 * Generates an immediate, structured, 100% local pedagogical template with $0 API cost
 * and 0 AI credits consumed. Fully compatible with MaterialViewer and Word/PDF export.
 */
export function generateSmartTemplateMaterial(
  moduleType: ModuleType,
  config: ActivityConfig
): MaterialContent {
  const safeConfig: ActivityConfig = {
    ...config,
    subject: config.subject.trim() || 'Asignatura General',
    topic: config.topic.trim() || 'Tema de estudio',
    level: config.level.trim() || 'Secundaria',
    duration: config.duration.trim() || '60 minutos',
  };
  const profile = detectDomain(safeConfig.subject);

  switch (moduleType) {
    case 'clase':
      return buildClassTemplate(safeConfig, profile);
    case 'taller':
      return buildWorkshopTemplate(safeConfig, profile);
    case 'evaluacion':
      return buildEvaluationTemplate(safeConfig, profile);
    case 'presentacion':
      return buildPresentationTemplate(safeConfig, profile);
    case 'guia':
      return buildLearningGuideTemplate(safeConfig, profile);
  }
}
