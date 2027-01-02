const { test, expect } = require('@playwright/test');

async function fits(page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
}
for (const width of [1440, 744, 390]) {
  test('Home, theme and interactive lesson at ' + width, async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.locator('main img').evaluate((img) => img.decode());
    await page.evaluate(() => document.fonts.ready);
    await fits(page);
    await page.screenshot({ path: info.outputPath('home.png') });
    await page.getByLabel('Use dark theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await page.reload();
    await expect(page.getByLabel('Use light theme')).toBeVisible();
    await page.getByLabel('Next example').click();
    await page.getByLabel('Next example').click();
    await page.getByText('Item A', { exact: true }).click();
    await expect(page.getByText('Correct. A arrived first.')).toBeVisible();
    await fits(page);
    await page.goto('/auth/signup?role=instructor');
    await expect(page.getByRole('button', { name: 'Instructor' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await fits(page);
  });
}

async function signedIn(page, role) {
  const user = { name: 'Ananya Rao', role, email: 'ananya@example.org' };
  const video = {
    _id: 'v1',
    title: 'Queues and stacks',
    summary: { shortSummary: 'Brief notes' },
    sourceType: 'youtube',
    createdAt: '2026-01-02',
    transcript: { segments: [{ startTime: 0, endTime: 30, text: 'Queues use first in, first out.' }] },
  };
  const classroom = {
    _id: 'c1',
    name: 'Data structures',
    instructorId: { name: 'Ananya Rao' },
    students: [],
    quizzes: [],
    videos: [video],
    classCode: 'CS210',
  };
  const routes = {
    'auth/me': { user },
    'coins/balance': { coins: 12 },
    'personal/history': { videos: [video] },
    'personal/video/v1': { video, quizzes: [] },
    'classroom/c1': { classroom },
    'classroom/c1/reviews': { rows: [], compared: 0 },
    'store/items': { items: [] },
    'chat/v1/history': { sessions: [] },
    ['classroom/' + role + '/my-classes']: { classrooms: [classroom] },
  };
  await page.addInitScript(() =>
    localStorage.setItem('accessToken', 'test.' + btoa(JSON.stringify({ exp: 9999999999 })) + '.test'),
  );
  await page.route('**/api/**', (route) => {
    const key = route.request().url().split('/api/')[1];
    return route.fulfill({ json: { success: true, ...routes[key] } });
  });
}
test('Study navigation and keyboard-safe confirmation', async ({ page }, info) => {
  await signedIn(page, 'student');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await expect(page.getByText('Queues and stacks')).toBeVisible();
  await fits(page);
  await page.goto('/personal');
  await page.getByLabel('Delete Queues and stacks').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await fits(page);
  await page.getByText('Queues and stacks').click();
  await expect(page.getByText('Generate assessment')).toBeVisible();
  await fits(page);
  await page.setViewportSize({ width: 744, height: 820 });
  await expect(page.getByLabel('Lecture and transcript')).toBeVisible();
  await fits(page);
  await page.locator('main').getByRole('button', { name: 'Ask AI' }).click();
  await expect(page.getByPlaceholder('Ask about this material…')).toBeEnabled();
});
test('Instructor tools', async ({ page }) => {
  await signedIn(page, 'instructor');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/college/instructor');
  await page.getByText('Data structures').click();
  await page.getByText('Assessments', { exact: true }).click();
  await page.getByText('Create an assessment').click();
  await expect(page.getByText('Generate draft')).toBeVisible();
  await fits(page);
});

test('Submitting a response opens a report without a native dialog', async ({ page }) => {
  await signedIn(page, 'student');
  await page.setViewportSize({ width: 390, height: 844 });
  const question = {
    _id: 'q1',
    question: 'Which rule does a queue follow?',
    options: [
      { label: 'A', text: 'First in, first out' },
      { label: 'B', text: 'Last in, first out' },
    ],
  };
  const quiz = {
    title: 'Data structures',
    format: 'practice',
    difficulty: 'medium',
    language: 'English',
    mcqMarks: 1,
    mcqs: [question],
    shortAnswerQuestions: [],
  };
  const results = {
    totalScore: 100,
    coinsEarned: 3,
    videoId: 'v1',
    sections: [{ name: 'Multiple choice', score: 1, max: 1 }],
    topics: [{ name: 'Queues', score: 1, max: 1 }],
    written: [],
    mcqMarks: 1,
    correctAnswers: 1,
    incorrectAnswers: 0,
    detailedResults: [
      {
        ...question,
        questionId: 'q1',
        selectedAnswer: 'A',
        correctAnswer: 'A',
        isCorrect: true,
        explanation: 'Queues use FIFO.',
      },
    ],
  };
  await page.route('**/api/quiz/demo/**', (route) =>
    route.fulfill({ json: { success: true, attempt: { attemptId: 'a1', quiz }, results } }),
  );
  await page.goto('/personal/quiz/demo');
  await page.getByText('A. First in, first out').click();
  await expect(page.getByText('Saved', { exact: true })).toBeVisible();
  await page.getByText('Submit assessment', { exact: true }).click();
  await page.getByRole('dialog').getByText('Submit', { exact: true }).click();
  await expect(page.getByText('Queues use FIFO.')).toBeVisible();
  await fits(page);
});
test('Reward confirmation and classroom analytics', async ({ page }) => {
  await signedIn(page, 'instructor');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route('**/api/store/items', (route) =>
    route.fulfill({ json: { items: [{ name: 'Study badge', cost: 5, _id: 'r1' }] } }),
  );
  await page.goto('/store');
  await page.getByText('5 coins').click();
  await page.getByRole('dialog').getByText('Cancel').click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.route('**/api/classroom/c1/analytics', (route) =>
    route.fulfill({
      json: {
        analytics: {
          className: 'Data structures',
          averageClassScore: 88,
          totalStudents: 1,
          completionRate: 100,
          assessments: [{ id: 'q1', name: 'Queues', count: 1, average: 88 }],
          studentPerformance: [{ id: 's1', name: 'Maya Patel', count: 1, average: 88 }],
        },
      },
    }),
  );
  await page.goto('/college/instructor/c1/analytics');
  await expect(page.getByText('Maya Patel')).toBeVisible();
  await fits(page);
});

test('Signup checks confirmation locally and keeps connection errors inline', async ({ page }) => {
  const requests = [];
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.route('**/api/auth/signup', (route) => {
    requests.push(route.request().postDataJSON());
    return route.abort('failed');
  });
  await page.goto('/auth/signup');
  await page.getByLabel('Full name').fill('Test Student');
  await page.getByLabel('Email').fill('student@example.org');
  await page.getByLabel('Password', { exact: true }).fill('fixture-only');
  const confirmation = page.getByLabel('Confirm password', { exact: true });
  await confirmation.fill('different');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(confirmation).toBeFocused();
  await expect(page.locator('form').getByRole('alert')).toHaveText('Passwords do not match.');
  expect(requests).toHaveLength(0);
  await confirmation.fill('fixture-only');
  await expect(page.locator('form').getByRole('alert')).toHaveCount(0);
  await page.getByRole('button', { name: 'Show password confirmation' }).click();
  await expect(confirmation).toHaveAttribute('type', 'text');
  await page.getByRole('button', { name: 'Create account' }).click();
  await expect(page.locator('form').getByRole('alert')).toContainText('Cannot reach EduTrace');
  expect(requests).toHaveLength(1);
  expect(requests[0]).not.toHaveProperty('confirmPassword');
  expect(errors).toEqual([]);
  await page.goto('/auth/login');
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Confirm password', { exact: true })).toHaveCount(0);
});

test('Past results, filtering and previous report URLs', async ({ page }) => {
  await signedIn(page, 'student');
  const report = {
    totalScore: 83,
    sections: [],
    topics: [],
    written: [],
    detailedResults: [],
    videoId: 'v1',
  };
  await page.route('**/api/quiz/history', (route) =>
    route.fulfill({
      json: {
        attempts: [
          { quizId: 'quiz1', attemptId: 'attempt1', title: 'Data structures', totalScore: 83 },
          {
            quizId: 'quiz2',
            attemptId: 'attempt2',
            title: 'Networks',
            classroom: 'Systems',
            totalScore: 70,
          },
        ],
      },
    }),
  );
  await page.route('**/api/quiz/quiz1/results/attempt1', (route) =>
    route.fulfill({ json: { success: true, results: report } }),
  );
  await page.goto('/personal/quiz/quiz1/results?attemptId=attempt1');
  await expect(page.getByText('83%')).toBeVisible();
  await page.getByText('All results').click();
  await page.getByRole('button', { name: 'Personal' }).click();
  await expect(page.getByText('Networks')).toHaveCount(0);
  await page.getByLabel('Search results').fill('data');
  await page.getByText('Data structures').click();
  await expect(page.getByText('83%')).toBeVisible();
});

test('PDF text and preview follow the same page without duplicate keys', async ({ page }) => {
  await signedIn(page, 'student');
  const warnings = [];
  page.on('console', (msg) => {
    if (/same key|unique.*key/i.test(msg.text())) warnings.push(msg.text());
  });
  const video = {
    _id: 'doc',
    title: 'Queue notes',
    sourceType: 'pdf',
    pageCount: 2,
    transcript: {
      segments: [
        { pageNumber: 1, text: 'First page' },
        { pageNumber: 2, text: 'Second page' },
      ],
    },
  };
  await page.route('**/api/personal/video/doc', (route) =>
    route.fulfill({ json: { video, quizzes: [] } }),
  );
  const PDFDocument = require(
    require.resolve('pdfkit', { paths: [require('node:path').resolve(__dirname, '../../backend')] }),
  );
  const pdf = new PDFDocument({ size: [640, 360], margin: 28 });
  const chunks = [];
  pdf.on('data', (chunk) => chunks.push(chunk));
  const complete = new Promise((resolve) => pdf.on('end', () => resolve(Buffer.concat(chunks))));
  pdf.text('First page').addPage().text('Second page');
  pdf.end();
  const body = await complete;
  await page.route('**/api/personal/pdf/doc/file', (route) =>
    route.fulfill({ body, contentType: 'application/pdf' }),
  );
  await page.route('**/api/personal/history', route => route.fulfill({ json: { videos: [video] } }));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/dashboard');
  await expect(page.locator('a[href="/personal/video/doc"] canvas')).toBeVisible();
  await page.goto('/personal');
  await expect(page.locator('a[href="/personal/video/doc"] canvas')).toBeVisible();
  await page.getByRole('button', {name: 'PDF document'}).click();
  await page.locator('input[type=file]').setInputFiles({ name: 'Notes.pdf', mimeType: 'application/pdf', buffer: body });
  const upload = page.getByRole('region', { name: 'Upload preview' });
  await expect(upload.locator('canvas')).toBeVisible();
  await upload.getByLabel('Next preview page').click();
  await expect(upload).toContainText('2 / 2');
  await fits(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.route('**/api/personal/generate-summary', (route) =>
    route.fulfill({
      json: {
        summary: {
          shortSummary: 'Queues preserve insertion order.',
          keyTopics: [
            {
              topic: 'Queue operations',
              description: 'Add at the back.',
              points: ['Remove from the front.'],
              citation: { pageNumber: 1, evidence: 'Page evidence' },
            },
          ],
          keyTerms: [{ term: 'FIFO', definition: 'First in, first out' }],
          takeaways: ['Track both ends.'],
        },
      },
    }),
  );
  await page.goto('/personal/video/doc');
  const canvas = (n) => page.locator('.react-pdf__Page[data-page-number="' + n + '"] canvas');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await expect(canvas(1)).toBeVisible();
  await button('Next').click();
  await expect(canvas(2)).toBeVisible();
  const width = (await canvas(2).boundingBox()).width;
  await button('Zoom in').click();
  await expect.poll(async () => (await canvas(2).boundingBox())?.width).toBeGreaterThan(width);
  await button('Text').click();
  await expect(page.getByText('Second page')).toBeVisible();
  await button('PDF').click();
  await button('Summary').click();
  await button('Generate summary').click();
  await expect(page.getByText('FIFO')).toBeVisible();
  await expect(page.getByText('Page evidence')).toBeHidden();
  await button('Page 1').click();
  await expect(canvas(1)).toBeVisible();
  await button('Fit to width').click();
  await page.screenshot({ path: test.info().outputPath('reader.png') });
  await page.setViewportSize({ width: 390, height: 840 });
  await fits(page);
  await button('Page 1 only').click();
  await button('Plan').click();
  await page.route('**/api/personal/agents/plan', (r) =>
    r.fulfill({ json: { plan: { steps: ['assess'], count: 3, difficulty: 'medium' } } }),
  );
  await page.route('**/api/personal/workflows', (r) =>
    r.fulfill({ status: 409, json: { message: 'Already saved' } }),
  );
  await page.getByLabel('What would you like to learn?').fill('Quiz me');
  await button('Preview plan').click();
  await page.getByRole('combobox', { name: 'Question type' }).click();
  await page.getByRole('option', { name: 'Short answer' }).click();
  const posted = page.waitForRequest('**/api/personal/workflows');
  await button('Start plan').click();
  expect((await posted).postDataJSON()).toMatchObject({
    selection: { pages: [1] },
    numMCQs: 0,
    short: 3,
  });
  await fits(page);
  expect(warnings).toEqual([]);
});

test('Upgrade a brief video summary and reveal timestamp evidence', async ({ page }) => {
  await signedIn(page, 'student');
  await page.route('**/api/personal/generate-summary', (route) =>
    route.fulfill({
      json: {
        summary: {
          shortSummary: 'Use a queue to process requests in order.',
          keyTopics: [
            {
              topic: 'Queues',
              description: 'Insertion order matters.',
              points: ['Serve the oldest request first.'],
              citation: { timestampRange: '00:00:00 - 00:00:30', evidence: 'First in, first out' },
            },
          ],
        },
      },
    }),
  );
  await page.goto('/personal/video/v1');
  await page.getByRole('button', { name: 'Summary', exact: true }).click();
  await page.getByText('Generate detailed summary').click();
  await expect(page.getByRole('button', { name: '00:00:00 - 00:00:30' })).toBeVisible();
  await page.getByText('Source excerpt').click();
  await expect(page.locator('blockquote')).toContainText('First in');
});

test('Plan approval, assessment, return from results and cited review', async ({ page }, info) => {
  await signedIn(page, 'student');
  const base = '**/api/personal/workflows';
  let run = 0;
  const goal = 'One difficult question then review my mistakes';
  const flow = {
    id: 'flow1',
    goal,
    title: 'Queues and stacks',
    videoId: 'v1',
    steps: ['assess', 'evaluate', 'revise'],
    remaining: ['assess', 'evaluate', 'revise'],
    status: 'ready',
    outputs: {},
    updatedAt: '2026-01-02',
  };
  await page.route('**/api/personal/agents/plan', (r) =>
    r.fulfill({
      json: {
        plan:
          r.request().postDataJSON().question === goal
            ? { steps: ['assess', 'revise'], count: 1, difficulty: 'hard' }
            : { steps: ['clarify'] },
      },
    }),
  );
  await page.route(base, (r) => {
    if (r.request().method() === 'GET') return r.fulfill({ json: { workflows: run ? [flow] : [] } });
    expect(r.request().postDataJSON()).toMatchObject({
      goal,
      numMCQs: 1,
      videoId: 'v1',
      steps: flow.steps,
      difficulty: 'hard',
    });
    return r.fulfill({ json: { workflow: flow } });
  });
  await page.route(base + '/flow1', (r) => r.fulfill({ json: { workflow: flow } }));
  await page.route(base + '/flow1/resume', (r) => {
    run++;
    if (run === 1)
      Object.assign(flow, {
        status: 'awaiting_submission',
        quizId: 'demo',
        remaining: ['evaluate', 'revise'],
        outputs: { assess: { quizId: 'demo' } },
      });
    else
      Object.assign(flow, {
        status: 'completed',
        attemptId: 'a1',
        remaining: [],
        outputs: {
          ...flow.outputs,
          evaluate: { totalScore: 100 },
          revise: {
            cards: [
              {
                questionId: 'q1',
                topic: 'Queues',
                explanation: 'Keep arrival order.',
                practice: 'Trace the queue.',
                citation: { startTime: 22, evidence: 'FIFO' },
              },
            ],
          },
        },
      });
    return r.fulfill({ json: { workflow: flow } });
  });
  const quiz = {
    title: 'Queue practice',
    format: 'practice',
    difficulty: 'hard',
    language: 'English',
    mcqMarks: 1,
    mcqs: [
      {
        _id: 'q1',
        question: 'Queue order?',
        options: [
          { label: 'A', text: 'FIFO' },
          { label: 'B', text: 'LIFO' },
        ],
      },
    ],
    shortAnswerQuestions: [],
  };
  const results = {
    totalScore: 100,
    quizId: 'demo',
    videoId: 'v1',
    sections: [],
    topics: [],
    written: [],
    detailedResults: [],
  };
  await page.route('**/api/quiz/demo/**', (r) =>
    r.fulfill({ json: { success: true, attempt: { attemptId: 'a1', quiz }, results } }),
  );
  await page.goto('/doubt-solver');
  await page.getByLabel('What would you like to learn?').fill('Help');
  await page.getByText('Preview plan').click();
  await expect(page.getByText(/Which concept/)).toBeVisible();
  await page.getByLabel('What would you like to learn?').fill(goal);
  await page.getByText('Preview plan').click();
  await expect(page.getByRole('combobox', { name: 'Difficulty' })).toHaveText('Hard');
  await page.screenshot({ path: info.outputPath('plan.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.getByText('Start plan', { exact: true }).click();
  await page.getByText('Open assessment', { exact: true }).click();
  await page.getByText('A. FIFO').click();
  await page.getByText('Submit assessment', { exact: true }).click();
  await page.getByRole('dialog').getByText('Submit', { exact: true }).click();
  await page.getByText('Continue study plan').click();
  await expect(page.getByText('Trace the queue.')).toBeVisible();
  await expect(page.getByText('0:22')).toHaveAttribute('href', '/personal/video/v1?t=22');
  await fits(page);
  await page.reload();
  await expect(page.getByText('3 of 3 complete')).toBeVisible();
  expect(run).toBe(2);
  await page.getByText('Start another plan').click();
  await expect(page.getByText(goal)).toBeVisible();
});

test('Saved classroom plan waits for instructor and retries safely', async ({ page }) => {
  await signedIn(page, 'student');
  const flow = {
    id: 'class1',
    classroomId: 'c1',
    steps: ['evaluate'],
    remaining: ['evaluate'],
    status: 'awaiting_review',
    outputs: {},
  };
  await page.route('**/api/personal/workflows/class1', (r) => r.fulfill({ json: { workflow: flow } }));
  let retry = false;
  await page.route('**/api/personal/workflows/class1/resume', (r) => {
    if (!retry) {
      retry = true;
      return r.fulfill({ status: 409, json: { message: 'Plan already running' } });
    }
    return r.fulfill({
      json: {
        workflow: {
          ...flow,
          quizId: 'demo',
          attemptId: 'a1',
          status: 'completed',
          remaining: [],
          outputs: { evaluate: { totalScore: 83 } },
        },
      },
    });
  });
  await page.goto('/doubt-solver/class1');
  await page.getByText('Check review').click();
  await expect(page.getByText('Plan already running')).toBeVisible();
  await page.getByText('Retry', { exact: true }).click();
  await expect(page.getByText('83%')).toBeVisible();
});

test('Review from results binds the selected attempt', async ({ page }) => {
  await signedIn(page, 'student');
  const results = {
    totalScore: 70,
    videoId: 'v1',
    sections: [],
    topics: [],
    written: [],
    detailedResults: [],
  };
  await page.route('**/api/quiz/demo/results/a2', (r) =>
    r.fulfill({ json: { success: true, results } }),
  );
  await page.route('**/api/personal/workflows', (r) =>
    r.fulfill({ status: 409, json: { message: 'Already saved' } }),
  );
  await page.goto('/results/demo?attemptId=a2');
  const request = page.waitForRequest('**/api/personal/workflows');
  await page.getByText('Review with AI').click();
  expect((await request).postDataJSON()).toMatchObject({
    quizId: 'demo',
    attemptId: 'a2',
    steps: ['evaluate', 'revise', 'recommend'],
  });
  await expect(page.getByText('Already saved')).toBeVisible();
});

test('Themed dropdowns support keyboard selection and Escape on mobile', async ({ page }, info) => {
  await signedIn(page, 'student');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/personal/video/v1');
  const difficulty = page.getByRole('combobox', { name: 'Difficulty' });
  await expect(difficulty).toHaveText('Medium');
  await difficulty.press('Enter');
  await expect(page.getByRole('option', { name: 'Hard' })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Medium' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByRole('option', { name: 'Hard' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(difficulty).toHaveText('Hard');
  await page.getByLabel('Use dark theme').click();
  await difficulty.click();
  await expect(page.getByRole('option', { name: 'Hard' })).toHaveAttribute('data-state', 'checked');
  await page.screenshot({ path: info.outputPath('dropdown.png') });
  await fits(page);
  await page.keyboard.press('Escape');
  await expect(difficulty).toBeFocused();
  await page.getByRole('combobox', { name: 'Mode' }).click();
  await page.getByRole('option', { name: 'Exam' }).click();
  await expect(page.getByLabel('Minutes')).toHaveValue('30');
});

test('Voice tutor supports permission denial, editable dictation and interrupted playback', async ({
  page,
}, info) => {
  await signedIn(page, 'student');
  await page.addInitScript(() => {
    let denied = true;
    window.SpeechRecognition = class {
      start() {
        if (denied) {
          denied = false;
          this.onerror({ error: 'not-allowed' });
          return;
        }
        const result = [{ transcript: 'What is FIFO?' }];
        result.isFinal = true;
        queueMicrotask(() => {
          this.onresult({ results: [result] });
          this.onend();
        });
      }
      abort() {}
      stop() {
        this.onend();
      }
    };
    Object.defineProperty(window, 'WebSocket', { value: null });
    Object.defineProperty(window, 'speechSynthesis', {
      value: {
        speak(u) {
          window.spoken = u.text;
        },
        cancel() {
          window.spoken = 'stopped';
        },
      },
    });
  });
  await page.route('**/api/personal/voice/tutor', (route) =>
    route.fulfill({
      json: {
        text: 'First in, first out.',
        citation: { timestampRange: '00:00:02 - 00:00:10', evidence: 'Queue order' },
      },
    }),
  );
  await page.goto('/personal/video/v1');
  const button = (name) => page.getByRole('button', { name, exact: true });
  await button('Voice').click();
  await button('Speak').click();
  await expect(page.getByText(/Microphone access denied/)).toBeVisible();
  await button('Speak').click();
  await expect(page.getByLabel('Tutor question')).toHaveValue('What is FIFO?');
  await button('Ask tutor').click();
  await expect(button('Stop playback')).toBeVisible();
  expect(await page.evaluate(() => window.spoken)).toBe('First in, first out.');
  await button('Stop playback').click();
  await button('Start hands-free').click();
  await expect(button('Interrupt')).toBeVisible();
  await button('End conversation').click();
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  await page.screenshot({ path: info.outputPath('voice.png') });
});

test('Text fallback viva, final cited feedback and deletion', async ({ page }) => {
  await signedIn(page, 'student');
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { value: null });
    Object.defineProperty(window, 'webkitSpeechRecognition', { value: null });
    Object.defineProperty(window, 'speechSynthesis', { value: null });
  });
  const session = {
    id: 'session1',
    language: 'English',
    count: 3,
    version: 0,
    turns: [],
    question: 'What is FIFO?',
    difficulty: 'medium',
  };
  await page.route('**/api/personal/voice/*', (route) => {
    const action = route.request().url().split('/').pop();
    if (action === 'history')
      return route.fulfill({ json: { sessions: session.complete ? [session] : [] } });
    if (action === 'remove') return route.fulfill({ json: { success: true } });
    if (action === 'answer') {
      session.turns.push({
        question: session.question,
        answer: 'FIFO',
        topic: 'Queues',
        score: 4,
        feedback: ['Good order'],
        revision: 'Trace arrivals',
        citation: { startTime: 2, transcriptExcerpt: 'A queue uses FIFO' },
      });
      session.version++;
      session.question = null;
      session.complete = session.turns.length === 3;
      session.score = 80;
    }
    if (action === 'next') {
      session.version++;
      session.question = 'Trace removal ' + session.turns.length;
    }
    return route.fulfill({ json: { session } });
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/personal/video/v1');
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await click('Voice');
  await click('Viva');
  await expect(page.getByText(/Speech recognition is unavailable/)).toBeVisible();
  await click('Start viva');
  for (let i = 0; i < 3; i++) {
    await page.getByLabel('Viva answer').fill('FIFO');
    await click('Submit answer');
    if (i < 2) await click('Next question');
  }
  await expect(page.getByText('Viva report · 80%')).toBeVisible();
  await page.getByText('Source excerpt', { exact: true }).first().click();
  await expect(page.getByText('A queue uses FIFO', { exact: true }).first()).toBeVisible();
  await click('All sessions');
  await click('Delete viva');
  await page.getByRole('dialog').getByText('Delete', { exact: true }).click();
  await expect(page.getByRole('button', { name: 'Delete viva' })).toHaveCount(0);
  await fits(page);
});

test('Results handoff, filter glide, expanding search and anchored sort', async ({ page }, info) => {
  await signedIn(page, 'student');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  let release;
  const wait = new Promise((resolve) => {
    release = resolve;
  });
  await page.route('**/api/quiz/history', async (route) => {
    await wait;
    await route.fulfill({
      json: {
        attempts: [
          {
            quizId: 'q1',
            attemptId: 'a1',
            title: 'Database fundamentals',
            totalScore: 60,
            completedAt: '2026-12-27',
            format: 'practice',
            difficulty: 'medium',
            questions: 10,
          },
          {
            quizId: 'q2',
            attemptId: 'a2',
            title: 'Network protocols',
            classroom: 'Systems',
            totalScore: 90,
            completedAt: '2026-12-26',
          },
        ],
      },
    });
  });
  await page.goto('/results');
  const skeleton = page.getByRole('status', { name: 'Loading results' });
  await expect(skeleton).toBeVisible();
  release();
  await expect(page.getByText('Database fundamentals')).toBeVisible();
  await expect(skeleton).toHaveCount(0);
  const search = page.getByLabel('Search results');
  const width = (await search.boundingBox()).width;
  await search.focus();
  await expect.poll(async () => (await search.boundingBox()).width).toBeGreaterThan(width + 100);
  await search.fill('database');
  await expect(page.getByText('Network protocols')).toHaveCount(0);
  await search.press('Escape');
  await search.press('Escape');
  await page.getByRole('combobox', { name: 'Sort results' }).click();
  await expect(page.getByRole('option', { name: 'Highest score' })).toBeVisible();
  await page.screenshot({ path: info.outputPath('sort.png'), animations: 'disabled' });
  await page.getByRole('option', { name: 'Highest score' }).click();
  await expect(page.locator('a.list-row').first()).toContainText('Network protocols');
  for (const w of [744, 390, 320]) {
    await page.setViewportSize({ width: w, height: 740 });
    const group = page.getByRole('group', { name: 'Assessment source' });
    await group.getByText('Personal').click();
    await expect(page.getByText('Network protocols')).toHaveCount(0);
    await group.getByText('Classes').click();
    await expect(page.getByText('Database fundamentals')).toHaveCount(0);
    await expect.poll(async () => (await group.boundingBox()).height).toBeLessThan(54);
    await fits(page);
    if (w === 390)
      await page.screenshot({ path: info.outputPath('mobile-results.png'), animations: 'disabled' });
  }
});

test('Learning plan, goal, flashcard review and adaptive practice', async ({ page }, info) => {
  await signedIn(page, 'student');
  const topic = {
    id: 't',
    name: 'Queue operations',
    title: 'Data structures',
    mastery: 50,
    latest: 50,
    difficulty: 'easy',
    sessions: 2,
    action: 'Revisit the source and try a simpler question',
    focus: 'c',
    due: 1,
  };
  const card = {
    id: 'c',
    front: 'Which item leaves the queue first?',
    back: 'The earliest arrival.',
    topicId: 't',
    videoId: 'v1',
    version: 0,
    citation: { pageNumber: 3 },
  };
  const profile = {
    goal: 5,
    progress: 2,
    topics: [
      topic,
      {
        ...topic,
        id: 'u',
        name: 'Stacks',
        latest: 90,
        mastery: 90,
        due: 0,
        difficulty: 'hard',
        action: 'Try a harder question to reinforce recall',
      },
    ],
    flashcards: [card],
    report: {
      current: { questions: 8, reviews: 2, average: 70 },
      previous: { average: 50 },
      days: [1, 2, 3, 4, 5, 6, 7].map((i) => ({
        date: '2026-06-0' + i,
        questions: i % 3,
        reviews: i % 4,
      })),
    },
  };
  await page.route('**/api/personal/learning**', (route) => {
    const action = new URL(route.request().url()).pathname.split('/').pop();
    const body = route.request().postDataJSON();
    let json = profile;
    if (action === 'goal') profile.goal = body.goal;
    if (action === 'review') {
      profile.flashcards = [];
      topic.due = 0;
      profile.progress++;
      json = { due: '2032-12-01T00:00:00Z' };
    }
    if (action === 'practice')
      json = {
        id: 'check',
        topic: 't',
        difficulty: 'easy',
        question: 'A enters before B. Who leaves first?',
        options: [
          { label: 'A', text: 'A' },
          { label: 'B', text: 'B' },
        ],
      };
    if (action === 'answer') {
      topic.mastery = 70;
      topic.difficulty = 'medium';
      topic.latest = 100;
      topic.sessions++;
      json = {
        correct: true,
        solution: 'A',
        explanation: 'A arrived first.',
        citation: card.citation,
        videoId: 'v1',
      };
    }
    return route.fulfill({ json });
  });
  await page.goto('/dashboard');
  await page.getByText('My learning', { exact: true }).click();
  await expect(page.getByText('50% mastery')).toBeVisible();
  await page.screenshot({ path: info.outputPath('learning.png') });
  await page.setViewportSize({ width: 390, height: 844 });
  await fits(page);
  const click = (name) => page.getByRole('button', { name, exact: true }).click();
  await click('Edit goal');
  await page.getByLabel('Daily goal', { exact: true }).fill('8');
  await click('Save');
  await expect(page.getByText(/2 of 8 questions/)).toBeVisible();
  await click('Review 1 card');
  await click('Reveal answer');
  await expect(page.getByText('The earliest arrival.')).toBeVisible();
  await expect(page.getByText('Page 3')).toHaveAttribute('href', '/personal/video/v1?page=3');
  await click('Got it');
  await expect(page.getByText(/No cards due/)).toBeVisible();
  await click('Plan');
  await click('Practice · easy');
  await click('A. A');
  await click('Check answer');
  await expect(page.getByText('Correct · 70% mastery')).toBeVisible();
  await click('See updated plan');
  await expect(page.getByText('Practice · medium')).toBeVisible();
  await click('Weekly');
  await expect(page.getByText(/20 percentage points above/)).toBeVisible();
  await fits(page);
  await page.screenshot({ path: info.outputPath('week.png') });
});

test('Students issue and revoke a scoped MCP key', async ({ page }) => {
  await signedIn(page, 'student');
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route('**/api/mcp/grants**', route => {
    const request = route.request();
    if (request.method() === 'DELETE') return route.fulfill({ status: 204 });
    if (request.method() === 'POST') {
      expect(request.postDataJSON()).toEqual({ name: 'Tutor', scopes: ['progress'] });
      return route.fulfill({ json: { grant: { _id: 'g1', name: 'Tutor', scopes: ['progress'], expiresAt: '2030-01-01' }, token: 'fixture-only' } });
    }
    return route.fulfill({ json: { grants: [] } });
  });
  await page.goto('/profile');
  await page.getByText('Assistant connections').click();
  await page.getByLabel('Assistant name').fill('Tutor');
  await page.getByLabel(/View results/).check();
  await page.getByText('Create key').click();
  await expect(page.getByLabel('Bearer token')).toHaveValue('fixture-only');
  await fits(page);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByLabel('Bearer token')).toHaveCount(0);
  await page.getByRole('button', { name: 'Revoke' }).click();
  await page.getByRole('button', { name: 'Revoke access' }).click();
  await expect(page.getByText('No assistants have access.')).toBeVisible();
});

test('Google Drive and Calendar wait for student confirmation', async ({ page }) => {
  await signedIn(page, 'student');
  await page.setViewportSize({ width: 390, height: 900 });
  await page.route('**/api/mcp/grants', route => route.fulfill({ json: { grants: [] } }));
  let writes = 0;
  let imports = 0;
  await page.route('**/api/integrations/google**', route => {
    const request = route.request();
    const path = new URL(request.url()).pathname.split('/').pop();
    if (path === 'files') {
      const params = new URL(request.url()).searchParams;
      const second = params.has('pageToken');
      const name = second ? 'CoursePresentation-2.pdf' :
        params.has('prefix') ? 'CoursePresentation.pdf' : 'SQL notes.pdf';
      return route.fulfill({json:{files:[{id:'pdf', name, size:540}],
        nextPageToken:second ? undefined : 'more'}});
    }
    if (path === 'import') {
      imports++;
      return route.fulfill({ json: { source: { _id: 'v1' } } });
    }
    if (path === 'preview') return route.fulfill({ json: { id: 'event', ...request.postDataJSON() } });
    if (path === 'confirm') {
      expect(request.postDataJSON()).toEqual({ id: 'event', confirmed: true });
      writes++;
      return route.fulfill({ json: { eventId: 'event' } });
    }
    return route.fulfill({ json: { configured: true, scopes: ['drive', 'calendar'] } });
  });
  await page.goto('/connections');
  await page.getByText('Browse PDFs').click();
  await page.getByLabel('Search Drive PDFs').fill('CoursePresentation');
  const search = page.waitForRequest(req => req.url().includes('prefix=CoursePresentation'));
  await page.getByLabel('Search Drive PDFs').press('Enter');
  await search;
  await expect(page.getByText('CoursePresentation.pdf')).toBeVisible();
  await page.getByLabel('Owned by me').check();
  await page.getByRole('button',{name:'Next',exact:true}).click();
  await expect(page.getByText('CoursePresentation-2.pdf')).toBeVisible();
  await page.getByRole('button',{name:'Previous',exact:true}).click();
  await expect(page.getByText('CoursePresentation.pdf')).toBeVisible();
  await fits(page);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  expect(imports).toBe(0);
  await page.getByLabel('Session title').fill('Practice SQL');
  await page.getByLabel('Start in local time').fill('2099-04-10T15:30');
  await fits(page);
  await page.getByText('Preview event').click();
  await expect(page.getByRole('dialog')).toContainText('Practice SQL');
  expect(writes).toBe(0);
  await page.getByRole('button', { name: 'Add event' }).click();
  await expect(page.getByText('Revision session added to Google Calendar.')).toBeVisible();
  expect(writes).toBe(1);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.getByRole('button', { name: 'Import PDF' }).click();
  await expect(page).toHaveURL(/personal\/video\/v1/);
  expect(imports).toBe(1);
});

test('Student dashboard uses real weekly totals, sidebar and video frames', async ({page},info) => {
  await signedIn(page,'student');
  await page.route('**/api/personal/learning**', route => route.fulfill({json:{
    report:{current:{average:75,questions:28},days:Array.from({length:7},(_,i)=>({
      date:'2026-12-2'+i,questions:i+1,reviews:1
    }))}
  }}));
  await page.route('**/api/personal/history',route=>route.fulfill({json:{videos:[
    {_id:'v1',youtubeVideoId:'fixture0001',title:'Redis in production',createdAt:'2026-12-21'}
  ]}}));
  await page.route('https://img.youtube.com/**',route=>route.fulfill({contentType:'image/svg+xml',
    body:'<svg xmlns="http://www.w3.org/2000/svg" width="320" height="180"><rect width="320" height="180" fill="#215e50"/></svg>'}));
  await page.goto('/dashboard');
  await expect(page.locator('.score-ring')).toHaveText('75%');
  await expect(page.locator('.activity-bars > div')).toHaveCount(7);
  await expect(page.locator('.material-frame img')).toBeVisible();
  await expect(page.locator('.signed-nav')).toHaveCSS('position','fixed');
  await fits(page);
  await page.screenshot({path:info.outputPath('overview.png')});
  await page.setViewportSize({width:390,height:844});
  await fits(page);
});
