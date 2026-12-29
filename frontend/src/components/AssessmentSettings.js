import s from '@/app/personal/study.module.css';

export const defaults = {
  numMCQs: 5,
  short: 0,
  long: 0,
  scenario: 0,
  mcqMarks: 1,
  writtenMarks: 5,
  language: 'English',
  bloom: 'understand',
  difficulty: 'medium',
  format: 'practice',
  timeLimit: 0,
};

export default function AssessmentSettings({ value, onChange }) {
  function field(key, label, options) {
    const update = (e) => {
      const next = { ...value, [key]: options ? e.target.value : Number(e.target.value) };
      if (key === 'format' && next.format === 'exam' && !next.timeLimit) next.timeLimit = 30;
      onChange(next);
    };
    return (
      <label>
        {label}
        {options ? (
          <select value={value[key]} onChange={update} style={{ width: '100%', marginTop: 6 }}>
            {options.map((o) => (
              <option key={o} value={o}>
                {o[0].toUpperCase() + o.slice(1)}
              </option>
            ))}
          </select>
        ) : (
          <input
            type="number"
            min={key === 'writtenMarks' ? 2 : key === 'mcqMarks' ? 1 : 0}
            max={key === 'timeLimit' ? 180 : key === 'numMCQs' ? 25 : key === 'writtenMarks' ? 20 : 10}
            value={value[key]}
            onFocus={(e) => e.target.select()}
            onChange={update}
          />
        )}
      </label>
    );
  }
  const written = value.short + value.long + value.scenario;
  return (
    <>
      <div className={s.fields}>
        {field('numMCQs', 'Multiple choice')}
        {field('short', 'Short answer')}
        {field('long', 'Long answer')}
        {field('scenario', 'Scenario')}
      </div>
      <div className={s.fields}>
        {field('mcqMarks', 'Marks per MCQ')}
        {field('writtenMarks', 'Written marks each')}
        {field('difficulty', 'Difficulty', ['easy', 'medium', 'hard'])}
        {field('bloom', 'Bloom’s level', [
          'remember',
          'understand',
          'apply',
          'analyze',
          'evaluate',
          'create',
        ])}
        {field('language', 'Language', ['English', 'Spanish', 'French', 'German', 'Portuguese'])}
        {field('format', 'Mode', ['practice', 'exam'])}
        {field('timeLimit', 'Minutes')}
      </div>
      <strong>
        {value.numMCQs + written} questions ·{' '}
        {value.numMCQs * value.mcqMarks + written * value.writtenMarks} marks
      </strong>
      <small>
        Choose up to 25 questions, including up to 10 written responses.
        {value.format === 'exam'
          ? ' Exams require a timer and hide source hints.'
          : ' Set minutes to 0 for untimed practice.'}
      </small>
    </>
  );
}
