import { Type, type Schema } from '@google/genai';

export const diagramSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    title: { type: Type.STRING, description: 'Título corto del esquema conceptual.' },
    subtitle: { type: Type.STRING, description: 'Subtítulo breve del mapa o secuencia.' },
    nodes: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING, description: 'Concepto o paso principal (máx. 5 palabras).' },
          detail: { type: Type.STRING, description: 'Explicación breve de 1 línea.' },
        },
        required: ['label', 'detail'],
      },
      description: 'Entre 4 y 5 nodos clave del esquema visual educativo.',
    },
  },
  required: ['title', 'subtitle', 'nodes'],
};

export function getSchemaForModule(moduleType: string): Schema {
  switch (moduleType) {
    case 'clase':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          summary: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING },
          objectives: { type: Type.ARRAY, items: { type: Type.STRING } },
          introduction: { type: Type.STRING },
          explanations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                heading: { type: Type.STRING },
                explanation: { type: Type.STRING },
                keyPoints: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['heading', 'explanation', 'keyPoints'],
            },
          },
          examples: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                scenario: { type: Type.STRING },
                walkthrough: { type: Type.STRING },
              },
              required: ['title', 'scenario', 'walkthrough'],
            },
          },
          activities: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                duration: { type: Type.STRING },
                modality: { type: Type.STRING },
                instructions: { type: Type.STRING },
              },
              required: ['name', 'duration', 'modality', 'instructions'],
            },
          },
          materialsNeeded: { type: Type.ARRAY, items: { type: Type.STRING } },
          conclusion: { type: Type.STRING },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'summary',
          'estimatedDuration',
          'objectives',
          'introduction',
          'explanations',
          'examples',
          'activities',
          'materialsNeeded',
          'conclusion',
          'diagram',
        ],
      };

    case 'taller':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          introduction: { type: Type.STRING },
          generalInstructions: { type: Type.ARRAY, items: { type: Type.STRING } },
          estimatedDuration: { type: Type.STRING },
          exercises: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                category: { type: Type.STRING },
                prompt: { type: Type.STRING },
                responseLines: { type: Type.INTEGER },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'category', 'prompt', 'responseLines', 'points'],
            },
          },
          rubric: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                criterion: { type: Type.STRING },
                excellent: { type: Type.STRING },
                good: { type: Type.STRING },
                needsWork: { type: Type.STRING },
              },
              required: ['criterion', 'excellent', 'good', 'needsWork'],
            },
          },
          answerKey: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                exerciseNumber: { type: Type.INTEGER },
                solution: { type: Type.STRING },
                teacherTip: { type: Type.STRING },
              },
              required: ['exerciseNumber', 'solution', 'teacherTip'],
            },
          },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'introduction',
          'generalInstructions',
          'estimatedDuration',
          'exercises',
          'rubric',
          'answerKey',
          'diagram',
        ],
      };

    case 'evaluacion':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          instructions: { type: Type.STRING },
          totalPoints: { type: Type.INTEGER },
          estimatedDuration: { type: Type.STRING },
          multipleChoice: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                question: { type: Type.STRING },
                options: { type: Type.ARRAY, items: { type: Type.STRING } },
                correctOption: { type: Type.STRING },
                explanation: { type: Type.STRING },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'question', 'options', 'correctOption', 'explanation', 'points'],
            },
          },
          trueFalse: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                statement: { type: Type.STRING },
                answer: { type: Type.BOOLEAN },
                justification: { type: Type.STRING },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'statement', 'answer', 'justification', 'points'],
            },
          },
          openQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                question: { type: Type.STRING },
                expectedAnswer: { type: Type.STRING },
                gradingCriteria: { type: Type.STRING },
                responseLines: { type: Type.INTEGER },
                points: { type: Type.INTEGER },
              },
              required: ['number', 'question', 'expectedAnswer', 'gradingCriteria', 'responseLines', 'points'],
            },
          },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'instructions',
          'totalPoints',
          'estimatedDuration',
          'multipleChoice',
          'trueFalse',
          'openQuestions',
          'diagram',
        ],
      };

    case 'presentacion':
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING },
          slides: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                slideNumber: { type: Type.INTEGER },
                title: { type: Type.STRING },
                layout: {
                  type: Type.STRING,
                  enum: ['portada', 'objetivos', 'contenido', 'ejemplo', 'actividad', 'cierre'],
                },
                bullets: { type: Type.ARRAY, items: { type: Type.STRING } },
                visualSuggestion: { type: Type.STRING },
                speakerNotes: { type: Type.STRING },
              },
              required: ['slideNumber', 'title', 'layout', 'bullets', 'visualSuggestion', 'speakerNotes'],
            },
          },
          diagram: diagramSchema,
        },
        required: ['title', 'subtitle', 'estimatedDuration', 'slides', 'diagram'],
      };

    case 'guia':
    default:
      return {
        type: Type.OBJECT,
        properties: {
          title: { type: Type.STRING },
          subtitle: { type: Type.STRING },
          estimatedDuration: { type: Type.STRING },
          introduction: { type: Type.STRING },
          learningGoals: { type: Type.ARRAY, items: { type: Type.STRING } },
          conceptualSections: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                title: { type: Type.STRING },
                body: { type: Type.STRING },
                summaryTable: {
                  type: Type.OBJECT,
                  properties: {
                    headers: { type: Type.ARRAY, items: { type: Type.STRING } },
                    rows: {
                      type: Type.ARRAY,
                      items: { type: Type.ARRAY, items: { type: Type.STRING } },
                    },
                  },
                  required: ['headers', 'rows'],
                },
              },
              required: ['title', 'body'],
            },
          },
          guidedPractice: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                number: { type: Type.INTEGER },
                prompt: { type: Type.STRING },
                responseLines: { type: Type.INTEGER },
              },
              required: ['number', 'prompt', 'responseLines'],
            },
          },
          selfAssessment: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendedResources: { type: Type.ARRAY, items: { type: Type.STRING } },
          diagram: diagramSchema,
        },
        required: [
          'title',
          'subtitle',
          'estimatedDuration',
          'introduction',
          'learningGoals',
          'conceptualSections',
          'guidedPractice',
          'selfAssessment',
          'recommendedResources',
          'diagram',
        ],
      };
  }
}

export function buildModulePrompt(moduleType: string, config: Record<string, unknown>): string {
  const subject = String(config.subject || '').slice(0, 100);
  const topic = String(config.topic || '').slice(0, 200);
  const level = String(config.level || '').slice(0, 80);
  const studentAge = String(config.studentAge || '').slice(0, 40);
  const studentCount = Number(config.studentCount || 25);
  const duration = String(config.duration || '60 minutos').slice(0, 60);
  const difficulty = String(config.difficulty || 'Intermedia').slice(0, 40);
  const learningObjective = String(config.learningObjective || '').slice(0, 600);
  const extraInstructions = String(config.extraInstructions || '').slice(0, 1000);

  const moduleDirectives: Record<string, string> = {
    clase:
      'Diseña una CLASE COMPLETA lista para dictar: 3-4 objetivos medibles, introducción motivadora, 3-4 explicaciones claras por subtema con puntos clave, 2-3 ejemplos concretos aplicados al contexto latinoamericano/colombiano, 2-3 actividades prácticas adaptadas al tamaño del grupo con tiempos definidos, materiales requeridos, conclusión y esquema visual de 4-5 nodos.',
    taller:
      'Diseña un TALLER PRÁCTICO imprimible: introducción breve, 4-5 instrucciones generales claras, 6 ejercicios variados y graduados (comprensión, aplicación, análisis y creación) con número sugerido de líneas para responder (3 a 6) y puntaje, una rúbrica de 3-4 criterios en tabla, un SOLUCIONARIO DETALLADO completo para cada ejercicio con consejos pedagógicos para el profesor, y un esquema visual de 4-5 nodos.',
    evaluacion:
      'Diseña una EVALUACIÓN ACADÉMICA rigurosa y justa: instrucciones claras, 5 preguntas de selección múltiple (con 4 opciones rotuladas A, B, C, D, opción correcta y retroalimentación), 4 enunciados de verdadero o falso (con respuesta booleana y justificación), 3 preguntas abiertas con respuesta esperada, criterios de calificación y líneas para escribir, puntaje total coherente, y un esquema visual de 4-5 nodos.',
    presentacion:
      'Diseña una PRESENTACIÓN EDUCATIVA DE 8 DIAPOSITIVAS lista para proyectar en clase: incluye portada, objetivos, 3-4 diapositivas de contenido claro (máx. 4 viñetas concisas por diapositiva), 1 diapositiva de ejemplo resuelto, 1 diapositiva de actividad en aula y 1 de cierre. Incluye sugerencia visual y notas completas del presentador (guion para el docente) en cada diapositiva, más un esquema visual de 4-5 nodos.',
    guia:
      'Diseña una GUÍA DE APRENDIZAJE PROFESIONAL lista para imprimir: portada/subtítulo, introducción, metas de aprendizaje, 3 secciones conceptuales profundas (incluye al menos 2 tablas comparativas o resumen estructuradas en summaryTable), 5 ejercicios de práctica guiada con líneas para responder, lista de verificación de autoevaluación (5 ítems), recursos recomendados y esquema visual de 4-5 nodos.',
  };

  return `
Actúa como un especialista senior en pedagogía, diseño curricular, formación técnica, tecnológica, profesional y didáctica en español para Colombia y Latinoamérica.
Crea un material educativo de calidad comercial listo para usar inmediatamente en clase, taller o formación práctica.

PARÁMETROS DE CONFIGURACIÓN:
- Asignatura o especialidad: ${subject}
- Tema central: ${topic}
- Nivel educativo: ${level}
- Edad aproximada de estudiantes: ${studentAge || 'Acorde al nivel educativo'}
- Cantidad de estudiantes: ${studentCount}
- Duración estimada: ${duration}
- Nivel de dificultad: ${difficulty}
- Objetivo de aprendizaje: ${learningObjective || 'Comprender y aplicar los fundamentos del tema con rigor y claridad.'}
- Instrucciones adicionales del docente: ${extraInstructions || 'Ninguna adicional.'}

TAREA ESPECÍFICA:
${moduleDirectives[moduleType] || moduleDirectives.clase}

REGLAS DE CALIDAD:
- Todo el contenido debe estar estrictamente enfocado en la asignatura o especialidad "${subject}", reflejando su nombre, terminología técnica/disciplinar real, procedimientos, normativas o casos prácticos propios de esa área en títulos, instrucciones, ejercicios, rúbricas y criterios de evaluación.
- Si "${subject}" corresponde a un área técnica, tecnológica, profesional u oficio (por ejemplo Mecánica, Criminalística, Electricidad, Electrónica, Seguridad y Salud en el Trabajo o cualquier especialidad personalizada), aplica rigor técnico, ejemplos reales de práctica profesional y criterios de desempeño acordes al área.
- Todo el contenido debe estar escrito en excelente español académico y técnico, claro, inclusivo y adaptado a la edad y nivel indicados.
- No uses texto de relleno, marcadores genéricos ni explicaciones superficiales; entrega contenido real, completo y útil.
- Responde únicamente con el objeto JSON solicitado según el esquema.
`.trim();
}

export const gradingSchema: Schema = {
  type: Type.OBJECT,
  properties: {
    detectedStudentName: {
      type: Type.STRING,
      description:
        'Nombre completo del estudiante detectado en las hojas fotografiadas si es visible y legible; si no aparece o no se adjuntaron fotos, devuelve cadena vacía "".',
    },
    scoreEarned: { type: Type.NUMBER, description: 'Puntaje total obtenido por el estudiante.' },
    totalPoints: { type: Type.NUMBER, description: 'Puntaje máximo posible de la evaluación.' },
    percentage: { type: Type.NUMBER, description: 'Porcentaje de acierto de 0 a 100.' },
    gradeScale5: { type: Type.NUMBER, description: 'Nota equivalente en escala colombiana de 0.0 a 5.0.' },
    overallFeedback: {
      type: Type.STRING,
      description: 'Retroalimentación pedagógica constructiva para el profesor y el estudiante.',
    },
    itemResults: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          section: {
            type: Type.STRING,
            enum: ['multipleChoice', 'trueFalse', 'openQuestion'],
          },
          number: { type: Type.INTEGER },
          studentAnswer: { type: Type.STRING },
          expectedAnswer: { type: Type.STRING },
          pointsEarned: { type: Type.NUMBER },
          maxPoints: { type: Type.NUMBER },
          isCorrect: { type: Type.BOOLEAN },
          feedback: { type: Type.STRING },
        },
        required: [
          'section',
          'number',
          'studentAnswer',
          'expectedAnswer',
          'pointsEarned',
          'maxPoints',
          'isCorrect',
          'feedback',
        ],
      },
    },
  },
  required: [
    'detectedStudentName',
    'scoreEarned',
    'totalPoints',
    'percentage',
    'gradeScale5',
    'overallFeedback',
    'itemResults',
  ],
};
