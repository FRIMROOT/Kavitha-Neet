import { DiagramRenderer } from "@/components/diagrams/diagram-renderer";
import { MathText } from "@/components/question-paper/math-text";
import { questionTables } from "@/lib/questions/question-tables";
import type { QuestionOption, SanitizedQuestion } from "@/types/domain";

export function QuestionDetails({ question }: { question: SanitizedQuestion }) {
  return (
    <>
      {(question.assertionText || question.reasonText) && (
        <div className="space-y-1 border-l-2 border-current/40 pl-2 text-sm">
          {question.assertionText && <p><strong>Assertion (A)</strong> <MathText text={question.assertionText} /></p>}
          {question.reasonText && <p><strong>Reason (R)</strong> <MathText text={question.reasonText} /></p>}
        </div>
      )}
      {questionTables(question).map((table, index) => (
        <div key={index} className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full text-left text-sm">
            <thead className="bg-secondary/40">
              <tr>{table.headers.map((header, column) => (
                <th key={column} scope="col" className="p-2"><MathText text={header} /></th>
              ))}</tr>
            </thead>
            <tbody>
              {table.rows.map((row, rowIndex) => (
                <tr key={rowIndex} className="border-t border-border/60">
                  {table.headers.map((_, column) => (
                    <td key={column} className="p-2"><MathText text={row[column] ?? ""} /></td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
      <DiagramRenderer spec={question.diagramSpec} />
    </>
  );
}

export function QuestionOptionContent({ option }: { option: QuestionOption }) {
  return (
    <span className="min-w-0 flex-1">
      <MathText text={option.text} />
      {option.diagramSpec && (
        <span className="mt-2 block">
          <DiagramRenderer spec={option.diagramSpec} inline />
        </span>
      )}
    </span>
  );
}
