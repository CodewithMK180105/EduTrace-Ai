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
