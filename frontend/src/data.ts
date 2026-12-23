// Dados ficticios para desenhar as telas; nada e salvo
export type Priority = 'Alta' | 'Média' | 'Baixa'
export type Entry = { who: string; what: string; when: string }
export type Task = {
  id: string
  title: string
  description: string
  status: string
  owner: string
  due: string
  priority: Priority
  history: Entry[]
}

export const ME = 'Pessoa Demonstração'
export const COLUMNS = ['A fazer', 'Em andamento', 'Em revisão', 'Concluído']
export const PROJECTS = ['Site novo', 'Implantação interna', 'Suporte']

const task = (n: number, title: string, status: string, owner: string, due: string, priority: Priority): Task => ({
  id: `TH-${n}`,
  title,
  description: 'Descrição de exemplo desta tarefa.',
  status,
  owner,
  due,
  priority,
  history: [{ who: 'Ana Exemplo', what: 'criou a tarefa', when: '01/12 09:00' }],
})

export const TASKS: Task[] = [
  task(1, 'Definir as cores do site', 'Concluído', 'Ana Exemplo', '05/12', 'Média'),
  task(2, 'Escrever o texto da página inicial', 'Em revisão', 'Bruno Teste', '24/12', 'Média'),
  task(3, 'Montar o formulário de contato', 'Em andamento', ME, '28/12', 'Alta'),
  task(4, 'Publicar em um endereço de teste', 'A fazer', 'Bruno Teste', '08/01', 'Baixa'),
  task(5, 'Revisar o acesso pelo celular', 'A fazer', ME, '10/01', 'Alta'),
]
