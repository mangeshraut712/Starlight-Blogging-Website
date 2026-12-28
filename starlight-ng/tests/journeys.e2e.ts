import { chromium } from 'playwright';
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
async function localOnly(browser:any) {
 await browser.route(/https?:\/\//, async (route:any)=> {
  if(new URL(route.request.url).hostname==='127.0.0.1') await route.continue();
  else await route.abort();
 });
}
async function login(app:any,screen:any,browser:any){
 await app.open('/login');
 await screen.getByLabel('Email Address').fill('author@example.test');
 await screen.getByLabel('Password',{exact:true}).fill('LocalPassword123!');
 await screen.getByRole('button',{name:'Sign In',exact:true}).click();
 await expect(browser).toHaveURL('/explore');
}
test('confirmed deletions remove the last card from search, community and bookmarks', async ({ app, browser, screen }) => {
  await localOnly(browser);
  await login(app, screen, browser);
  // Leave the shared local story intact for the other journeys.
  await browser.route('**/api/delete-post/1', route => route.fulfill({ status: 200, json: 'Post was deleted' }));
  for (const [path, empty] of [
    ['/search?q=astronomy', 'No posts found'],
    ['/community/Science', 'No posts in this community yet.'],
    ['/bookmarks', 'No saved stories yet'],
  ]) {
    if (path === '/bookmarks') {
      // Keep this test independent of the suite's separate save/reload journey.
      await browser.route('**/api/bookmarks', route => route.fulfill({
        status: 200,
        json: [{ id: 1, author_id: 1, title: 'Synthetic astronomy story', label: 'Science' }],
      }));
    }
    await app.open(path);
    await screen.getByRole('button', { name: 'Delete post', exact: true }).click();
    await screen.getByRole('button', { name: 'Yes', exact: true }).click();
    await expect(browser.locator('app-post-cart')).toHaveCount(0);
    await expect(screen.getByText(empty, { exact: false })).toBeVisible();
    if (path.startsWith('/search')) await expect(browser.locator('.results-count')).toContainText('Found 0 results');
  }
});

test('search returns the seeded published article and no-result state',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/search');
 await screen.getByPlaceholder('Search posts, authors, topics...').fill('astronomy');
 await screen.getByRole('button',{name:'Search',exact:true}).click();
 await expect(screen.getByText('Synthetic astronomy story',{exact:true})).toBeVisible();
 await screen.getByPlaceholder('Search posts, authors, topics...').fill('nonexistent-universe');
 await screen.getByRole('button',{name:'Search',exact:true}).click();
 await expect(screen.getByRole('heading',{name:'No posts found'})).toBeVisible();
});
test('community article detail and unauthenticated conversation prompt',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/community/Science');
 await screen.getByText('Synthetic astronomy story',{exact:true}).click();
 await expect(screen.getByRole('heading',{name:'Synthetic astronomy story',exact:true})).toBeVisible();
 await expect(screen.getByText('Local stars and planets article content.',{exact:true})).toBeVisible();
 await expect(screen.getByText('to join the conversation.',{exact:false})).toBeVisible();
});
test('real login session persists comment and bookmark across reload',async({app,browser,screen})=>{
 await localOnly(browser);await login(app,screen,browser);await app.open('/post/synthetic-astronomy-story');
 await screen.getByPlaceholder('Share your thoughts...').fill('Synthetic local thoughtful response');
 await screen.getByRole('button',{name:'Publish',exact:true}).click();
 await expect(screen.getByText('Synthetic local thoughtful response',{exact:true})).toBeVisible();
 await screen.getByRole('button',{name:'Save',exact:true}).click();
 await expect(screen.getByRole('button',{name:'Saved',exact:true})).toBeVisible();
 await app.open('/bookmarks');await expect(screen.getByText('Synthetic astronomy story',{exact:true})).toBeVisible();
 await app.open('/post/synthetic-astronomy-story');await expect(screen.getByText('Synthetic local thoughtful response',{exact:true})).toBeVisible();
});
test('protected publishing redirects anonymous visitors and invalid login fails',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/new-post');
 await expect(screen.getByRole('heading',{name:'Welcome Back'})).toBeVisible();
 await screen.getByLabel('Email Address').fill('missing@example.test');await screen.getByLabel('Password',{exact:true}).fill('WrongPassword123!');
 await screen.getByRole('button',{name:'Sign In',exact:true}).click();await expect(screen.getByRole('alert')).toContainText('credentials');
});
test('registration publishes through the local rich text editor, edits and deletes own story',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/registration');
 await screen.getByLabel('First Name').fill('Local');await screen.getByLabel('Last Name').fill('Writer');
 await screen.getByLabel('Email Address').fill('writer@example.test');await screen.getByLabel('Password',{exact:true}).fill('WriterPassword123!');await screen.getByLabel('Confirm Password').fill('WriterPassword123!');
 await screen.getByRole('button',{name:'Create Account',exact:true}).click();await expect(browser).toHaveURL('/explore');
 await app.open('/new-post');await screen.getByLabel('Post Title').fill('Locally published synthetic story');await screen.getByLabel('Community',{exact:true}).selectOption('Technology');
 await browser.frameLocator('iframe.tox-edit-area__iframe').locator('body').fill('A meaningful isolated story written through the real local rich text editor.');
 let release!: () => void;
 const pending = new Promise<void>(resolve => { release = resolve; });
 const endpoint = '**/api/new-post';
 await browser.route(endpoint, async route => {
   await pending;
   await route.fulfill({ status: 500, json: { error: 'Synthetic publish failure' } });
 });
 try {
   await screen.getByRole('button', { name: 'Publish Post', exact: true }).click();
   await expect(browser.locator('#input-title')).toBeDisabled();
   await expect(browser.locator('#label-select')).toBeDisabled();
   await expect(screen.getByRole('button', { name: 'Cancel', exact: true })).toBeDisabled();
 } finally {
   release();
 }
 await expect(screen.getByRole('alert')).toContainText('Failed to create post');
 await browser.unroute(endpoint);
 await expect(browser.locator('#input-title')).toHaveValue('Locally published synthetic story');
 await expect(browser.frameLocator('iframe.tox-edit-area__iframe').locator('body')).toContainText('A meaningful isolated story');
 await screen.getByRole('button',{name:'Publish Post',exact:true}).click();
 await expect(screen.getByText('Locally published synthetic story',{exact:true})).toBeVisible();
 await app.open('/my-posts');await screen.getByRole('button',{name:'Edit post',exact:true}).click();
 await screen.getByLabel('Post Title').fill('Updated synthetic story title');
 await browser.frameLocator('iframe.tox-edit-area__iframe').locator('body').fill('Updated real editor content persists after the save and reload.');
 await screen.getByRole('button',{name:'Save Changes',exact:true}).click();
 await app.open('/my-posts');await expect(screen.getByText('Updated synthetic story title',{exact:true})).toBeVisible();
 await screen.getByText('Updated synthetic story title',{exact:true}).click();await expect(browser.locator('.article-body')).toContainText('Updated real editor content persists after the save and reload.');
 await app.open('/my-posts');await screen.getByRole('button',{name:'Delete post',exact:true}).click();await screen.getByRole('button',{name:'Yes',exact:true}).click();
 await expect(screen.getByText('Updated synthetic story title',{exact:true})).not.toBeVisible();
 await app.open('/search?q=Updated%20synthetic%20story%20title');await expect(screen.getByRole('heading',{name:'No posts found'})).toBeVisible();
});
test('reader follows and unfollows an author with persisted state',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/login');await screen.getByLabel('Email Address').fill('reader@example.test');await screen.getByLabel('Password',{exact:true}).fill('ReaderPassword123!');await screen.getByRole('button',{name:'Sign In',exact:true}).click();await expect(browser).toHaveURL('/explore');
 await app.open('/post/synthetic-astronomy-story');await screen.getByRole('button',{name:'Follow',exact:true}).click();await expect(screen.getByRole('button',{name:'Following',exact:true})).toBeVisible();
 await app.open('/post/synthetic-astronomy-story');await expect(screen.getByRole('button',{name:'Following',exact:true})).toBeVisible();await screen.getByRole('button',{name:'Following',exact:true}).click();await expect(screen.getByRole('button',{name:'Follow',exact:true})).toBeVisible();
 await screen.getByRole('button',{name:'Synthetic Author',exact:false}).click();await expect(browser).toHaveURL('/author/synthetic-author');
 await expect(screen.getByText('Synthetic astronomy story',{exact:true})).toBeVisible();
});
test('theme and navigation render without overflow at mobile and desktop widths',async({app,browser,screen})=>{
 await localOnly(browser);
 for(const width of [375,1440]){
  await browser.setViewport({width,height:900});await app.open('/explore');await expect(screen.getByText('Synthetic astronomy story',{exact:true})).toBeVisible();
  for(const theme of ['dark','light']){
   await browser.evaluate((value)=>localStorage.setItem('starlight_theme',value),theme);await app.open('/explore');
   await expect(screen.getByText('Synthetic astronomy story',{exact:true})).toBeVisible();
   const nav=width===375?browser.locator('.mobile-toggle'):browser.locator('.desktop-nav');await expect(nav).toBeVisible();const bounds=await nav.boundingBox();await expect(bounds).not.toBe(null);await expect(bounds!.x).toBeGreaterThanOrEqual(0);await expect(bounds!.x+bounds!.width).toBeLessThanOrEqual(width);
   const state=await browser.evaluate(()=>({theme:document.documentElement.getAttribute('data-theme'),overflow:document.documentElement.scrollWidth>innerWidth+1}));
   await expect(state.theme).toBe(theme);await expect(state.overflow).toBe(false);await browser.evaluate(async()=>{window.scrollTo(0,0);await Promise.all(document.getAnimations().filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});await app.screenshot(`${width}-${theme}-explore`);
  }
  if(width===375){await screen.getByRole('button',{name:'Toggle navigation menu'}).click();await browser.locator('.mobile-menu a[href="/communities"]').click();}else await browser.locator('.desktop-nav a[href="/communities"]').click();
  await expect(browser).toHaveURL('/communities');
 }
});
test('own card response can be created edited and deleted with reload verification',async({app,browser,screen})=>{
 await localOnly(browser);await login(app,screen,browser);await app.open('/my-posts');
 await browser.locator('.card-stats button').nth(1).click();await screen.getByPlaceholder('Write a response...').fill('Card response for local edit verification');await screen.getByRole('button',{name:'Respond',exact:true}).click();
 await expect(screen.getByText('Card response for local edit verification',{exact:true})).toBeVisible();
 const response=browser.locator('.list').filter({hasText:'Card response for local edit verification'});
 await response.getByRole('button',{name:'Edit comment'}).click();await browser.locator('.edit-comment-input').fill('Edited response persists in SQLite');await screen.getByRole('button',{name:'Save',exact:true}).click();
 await app.open('/my-posts');await browser.locator('.card-stats button').nth(1).click();await expect(screen.getByText('Edited response persists in SQLite',{exact:true})).toBeVisible();
 await browser.onDialog(async dialog=>{await expect(dialog.message).toBe('Delete this comment?');await dialog.accept();});await browser.locator('.list').filter({hasText:'Edited response persists in SQLite'}).getByRole('button',{name:'Delete comment'}).click();await expect(screen.getByText('Edited response persists in SQLite',{exact:true})).not.toBeVisible();
 await app.open('/post/synthetic-astronomy-story');await expect(screen.getByText('Edited response persists in SQLite',{exact:true})).not.toBeVisible();
});
test('search community filtering distinguishes matching and empty categories',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/search');await browser.locator('select[name="labelFilter"]').selectOption('Science');await screen.getByRole('button',{name:'Search',exact:true}).click();await expect(screen.getByText('Synthetic astronomy story',{exact:true})).toBeVisible();
 await browser.locator('select[name="labelFilter"]').selectOption('Fantasy');await screen.getByRole('button',{name:'Search',exact:true}).click();await expect(screen.getByRole('heading',{name:'No posts found'})).toBeVisible();
 await screen.getByRole('button',{name:'Clear',exact:true}).click();await expect(screen.getByRole('heading',{name:'No posts found'})).not.toBeVisible();
});
test('profile name update persists and logout clears the server session',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/login');await screen.getByLabel('Email Address').fill('reader@example.test');await screen.getByLabel('Password',{exact:true}).fill('ReaderPassword123!');await screen.getByRole('button',{name:'Sign In',exact:true}).click();await expect(browser).toHaveURL('/explore');
 await app.open('/update-profile');await browser.locator('#first-name').fill('Updated');await browser.locator('#last-name').fill('Reader');await screen.getByRole('button',{name:'Update Profile',exact:true}).click();await expect(screen.getByText('Profile updated successfully!',{exact:true})).toBeVisible();
 await app.open('/update-profile');await expect(browser.locator('#first-name')).toHaveValue('Updated');await expect(browser.locator('#last-name')).toHaveValue('Reader');
 await screen.getByRole('button',{name:'Account',exact:true}).click();await browser.locator('.dropdown-menu .logout-item').click();
 await app.open('/bookmarks');await expect(screen.getByRole('heading',{name:'Welcome Back'})).toBeVisible();
 const state=await browser.evaluate(async()=> ({user:await (await fetch('/api/current_user')).json(),bookmarks:(await fetch('/api/bookmarks')).status}));await expect(state.user.error).toContain('Not authorized');await expect(state.user.id).toBe(undefined);await expect(state.bookmarks).toBe(401);
});
test('development recovery resets a synthetic password locally without email delivery',async({app,browser,screen})=>{
 await localOnly(browser);await app.open('/recovery');await screen.getByPlaceholder('Email address',{exact:true}).fill('reader@example.test');await screen.getByRole('button',{name:'Send reset link',exact:true}).click();
 await screen.getByPlaceholder('New Password',{exact:true}).fill('NewReaderPassword123!');await screen.getByPlaceholder('Confirm Password',{exact:true}).fill('NewReaderPassword123!');await screen.getByRole('button',{name:'Change Password',exact:true}).click();
 await expect(screen.getByRole('heading',{name:'Welcome Back'})).toBeVisible();await screen.getByLabel('Email Address').fill('reader@example.test');await screen.getByLabel('Password',{exact:true}).fill('NewReaderPassword123!');await screen.getByRole('button',{name:'Sign In',exact:true}).click();await expect(browser).toHaveURL('/explore');
});
test('reduced motion preserves readable cards at mobile and desktop widths',async({app,browser})=>{
 await localOnly(browser);await app.open('/explore');const origin=await browser.evaluate(()=>location.origin);
 const motionBrowser=await chromium.launch();
 try{
  for(const width of [375,1440]){
   const context=await motionBrowser.newContext({viewport:{width,height:900},reducedMotion:'reduce'});
   try{
    const page=await context.newPage();await page.route(/https?:\/\//,r=>new URL(r.request().url()).hostname==='127.0.0.1'?r.continue():r.abort());await page.goto(origin+'/explore');await page.getByText('Synthetic astronomy story',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.querySelector('.post-card-wrapper')&&Number(getComputedStyle(document.querySelector('.post-card-wrapper')!).opacity)===1);
    const state=await page.evaluate(()=>({reduced:matchMedia('(prefers-reduced-motion: reduce)').matches,duration:parseFloat(getComputedStyle(document.querySelector('.post-card-wrapper')!).animationDuration),overflow:document.documentElement.scrollWidth>innerWidth+1}));
    await expect(state.reduced).toBe(true);await expect(state.duration).toBeLessThan(0.001);await expect(state.overflow).toBe(false);
    await page.screenshot({path:`.e2e/reduced-motion-${width}.png`,fullPage:true});
   }finally{await context.close();}
  }
 }finally{await motionBrowser.close();}
});

test('a failed edit keeps the submitted title and body available for retry', async ({ app, browser, screen }) => {
  await localOnly(browser);
  await login(app, screen, browser);
  await app.open('/edit-post/1');
  const title = browser.locator('#edit-title');
  const body = browser.frameLocator('iframe.tox-edit-area__iframe').locator('body');
  await title.fill('Synthetic revision for retry');
  await body.fill('Preserve this paragraph while a save is pending.');
  let release!: () => void;
  const pending = new Promise<void>(resolve => { release = resolve; });
  await browser.route('**/api/update-post/1', async route => {
    await pending;
    await route.fulfill({ status: 500, json: { error: 'Synthetic update failure' } });
  });
  try {
    await screen.getByRole('button', { name: 'Save Changes', exact: true }).click();
    await expect(title).toBeDisabled();
    await expect(body).toHaveAttribute('contenteditable', 'false');
  } finally {
    release();
  }
  await expect(screen.getByRole('alert')).toContainText('Failed to update post');
  await expect(title).toHaveValue('Synthetic revision for retry');
  await expect(body).toContainText('Preserve this paragraph');
  await title.fill('Second synthetic revision');
  await body.fill('Revised after failure.');
});

for (const editor of ['new', 'edit']) {
  test(`${editor} story title keeps Unicode text intact at the character limits`, async ({ app, browser, screen }) => {
    await localOnly(browser);
    await login(app, screen, browser);
    await app.open(editor === 'new' ? '/new-post' : '/edit-post/1');
    const title = screen.getByLabel('Post Title');
    const save = screen.getByRole('button', editor === 'new' ? 'Publish Post' : 'Save Changes');
    if (editor === 'new') {
      await screen.getByLabel('Community', { exact: true }).selectOption('Technology');
      await browser.frameLocator('iframe.tox-edit-area__iframe').locator('body').fill('A local story.');
    }
    const limit = '🌙'.repeat(199) + '星';
    await title.fill(limit);
    await expect(title).toHaveValue(limit);
    await expect(save).toBeEnabled();
    await title.fill(limit + '!');
    await expect(title).toHaveValue(limit + '!');
    await expect(save).toBeDisabled();
    await expect(browser.locator('#title-help')).toContainText('201/200');
    await title.fill('  🌙🌙🌙🌙  ');
    await expect(save).toBeDisabled();
    await title.fill('  🌙🌙🌙🌙星  ');
    await expect(save).toBeEnabled();
  });
}
