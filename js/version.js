// ═══════════════════════════════════════════════════════════════
//  version.js — single source of truth for the app version
// ───────────────────────────────────────────────────────────────
//  Bump APP_VERSION on every release and add a matching entry to
//  the TOP of APP_CHANGELOG. The version is shown on the login
//  screen (bottom-left) and in Settings › About, so a user can
//  always tell you which build they're running.
//
//  Semantic versioning — MAJOR.MINOR.PATCH:
//    MAJOR  breaking data/UX changes
//    MINOR  new features, backwards-compatible
//    PATCH  bug fixes and small tweaks
//
//  Keep this in step with the service-worker CACHE name in sw.js.
//
//  Each entry also feeds "What's new" (js/pages/whatsnew.js):
//    headline   what the user can now do, ≤ 70 chars, second person
//    benefits   2–3 user-facing bullets, ≤ 110 chars each
//    link       optional { page, label }: the Try it button and the
//               nav item that gets a "New" badge
//    requires   optional beta flag the link depends on ('tax')
//    highlight  optional. X.Y.0 releases show the Dashboard card and
//               patches don't; set true for a patch that adds
//               something users want to know about, false for a
//               MINOR that is purely internal
//  `notes` stay the detailed list in Settings › About.
//  Writing guide: docs/specs/whats-new.md §6.
// ═══════════════════════════════════════════════════════════════

var APP_VERSION = '2.19.0';

// Newest first. `date` is ISO YYYY-MM-DD. `notes` is a short list
// of human-readable highlights shown in the Settings history.
var APP_CHANGELOG = [
  {
    version: '2.19.0',
    date: '2027-01-02',
    title: 'A simpler start',
    headline: 'Setting up Kelda now takes four short screens',
    highlight: false,
    benefits: [
      'New people choose a name, a PIN and their first bank file, then land on a Home with figures',
      'Setting the PIN signs you in, with no second PIN entry',
      'Tap the kind of account (everyday, savings, credit card or offset) instead of typing it',
      'A short setup card on Home points to importing, sorting and a yearly budget',
    ],
    notes: [
      'The welcome screen shows an illustration of Kelda’s Home',
      'The plan picker, account naming, mortgage and asset questions and the recap screen are gone from setup',
      'The “Welcome back” screen after each sign-in is gone; a backup reminder now appears on Home instead',
      'Quick Start no longer opens by itself, and is still in the menu',
      'The Forgot PIN text now says plainly that the PIN locks the screen and the data isn’t encrypted',
      'Re-run setup in Settings no longer changes your accounts',
    ],
  },
  {
    version: '2.18.0',
    date: '2027-01-02',
    title: 'Calmer Bills, Bank accounts and Goals',
    headline: 'See what’s due, what you hold and how each goal is going',
    highlight: true,
    benefits: [
      'Bills opens on what’s due in the next 30 days, with bills that may have ended set apart',
      'Bank accounts shows total cash and each balance with the date it’s from',
      'Goals shows where each goal should be by now, and says plainly if it’s on track',
    ],
    link: { page: 'bills', label: 'See your Bills' },
    notes: [
      'Bills: tap a bill for what was paid each year, missed payments and amount changes, or mark it as ended',
      'Bills: see what bills cost this year against last year, from actual payments',
      'Bank accounts: tap an account for its 12-month chart, monthly balances and imported statements; accounts can be marked as closed',
      'Goals: each goal shows a marker for the plan, and Behind, On track or Ahead; goals can have a starting amount',
      'Bills now work out dates in local time, so weeks and months no longer land a day early in Sydney',
      'An installed Kelda now opens its saved copy when the site itself is unavailable',
      'The classic Bills, Bank accounts and Goals pages are still one tap away',
      'Closed accounts stop counting in Home, net worth and cash totals from the month they close',
      'Home now judges goals by the same plan line as the Goals page',
    ],
  },
  {
    version: '2.17.0',
    date: '2027-01-02',
    title: 'A calmer Spending page',
    headline: 'See the year’s spending, then the payments behind it',
    highlight: true,
    benefits: [
      'Spending opens on last year’s total against your budget, with a chart you can tap by month',
      'A “to sort” prompt shows payments without a category, and search finds any payment',
      'Year in review shows each category against its budget and the year before',
    ],
    link: { page: 'transactions', label: 'See your Spending' },
    notes: [
      'Transactions is now called Spending, grouped by month with a total for each month',
      'Tap a month in the chart to see only that month, or tap “to sort” to see payments without a category',
      'Year in review compares like for like: a year so far is set against the same months of the year before',
      'Transfers are listed and labelled, but never counted as spending',
      'The classic list is still there for bulk edits and re-categorising',
    ],
  },
  {
    version: '2.16.0',
    date: '2027-01-02',
    title: 'Password-protected backups',
    headline: 'Lock your backup files with a password',
    highlight: true,
    benefits: [
      'Choose a password when you back up, so the file stays private in email or cloud storage',
      'Restoring asks for the password, and older backups still restore as before',
      'Kelda never keeps the password, so store it somewhere safe: a forgotten one can’t be recovered',
    ],
    link: { page: 'export', label: 'Back up now' },
    notes: [
      'Back up now asks whether to protect the file with a password of at least 8 characters, or download it without one',
      'A protected backup is encrypted on this device (AES-GCM, with a key made from your password), and nothing in the file is readable without it',
      'The backup password is separate from your PIN, and Kelda can’t recover it',
    ],
  },
  {
    version: '2.15.2',
    date: '2027-01-02',
    title: 'The rest of the figure fixes',
    headline: 'Figures now agree across every page',
    highlight: true,
    benefits: [
      'Net worth, debts, goals and bank account figures use the right balances, dates and signs',
      'Imported accounts show their names, and deleting things no longer leaves parts behind',
      'Borrowing Power splits income by type and person, with this year’s HELP repayment rates',
    ],
    notes: [
      'The classic dashboard pro-rates budgets like the Budget page, and no longer adds debts to total assets',
      'Net worth shows investments as their own row and the offset account once',
      'The monthly CSV export leaves out transfers, and imported bank accounts match your accounts by name',
      'Deleting a transaction removes its transfer pair, and deleted built-in rules stay deleted',
      'Deleting a subcategory can be undone, and deleting a category removes its rules',
      'Goals use a 6-month pace and say when a balance is old; editing a past month keeps that month’s date',
      'Debt labels show icons, payoff dates count the offset, and debt to income uses whole months',
      'Insurance remembers the needs analysis and lets you set each person’s share of the mortgage',
      'Top Holdings groups purchases of the same investment',
      'Super records a history point when you finish editing, and the drawdown is in today’s dollars',
      'Graphs labels, year comparisons, zero values on Mortgage, Tax for one person and Quick Start ticks are fixed',
    ],
  },
  {
    version: '2.15.1',
    date: '2027-01-02',
    title: 'Safer imports and clearer PIN wording',
    headline: 'Imported files and backups can no longer change how Kelda behaves',
    highlight: false,
    benefits: [
      'Names and descriptions from bank files and backups always show as plain text',
      'Insurance document links only open web addresses',
      'Setup and Settings now say plainly that the PIN locks the screen and doesn’t encrypt your data',
    ],
    notes: [
      'Text from imports, backups and forms is escaped everywhere Kelda shows it, including buttons and the insurance report',
      'The site now sends a content security policy, so Kelda can only load and send data to its own address',
      'A policy document link that isn’t a web address shows as text instead of a link',
      'The PIN wording in setup, sign-in and Settings says what it protects: the screen, not the data itself',
    ],
  },
  {
    version: '2.15.0',
    date: '2027-01-02',
    title: 'A calmer Home',
    headline: 'See your year at a glance, with the rest a tap away',
    highlight: true,
    benefits: [
      'Home opens on last year’s spending against its budget, with a chart of how the year ran',
      '“Worth a look” lists what changed in the year you pick, and you can dismiss what you’ve seen',
      'Move, resize and hide tiles, hide amounts with one tap, or go back to the classic dashboard from Edit',
    ],
    link: { page: 'dashboard', label: 'See your Home' },
    notes: [
      'Home now has a year picker, a spending chart against the yearly budget, and tiles for the budget, bank balances, bills, savings goals, the cashflow forecast and net worth',
      'Insights about a year follow the year you pick. Bills that may have ended and bank accounts not updated for a week always show',
      'Edit lets you reorder, resize, hide and bring back tiles. Edit also has a button to go back to the classic dashboard',
      'Hide amounts blurs figures on Home and Budget, for when someone can see your screen',
    ],
  },
  {
    version: '2.14.0',
    date: '2027-01-02',
    title: 'A calmer Budget, by the year',
    headline: 'See each year’s spending against a yearly budget',
    highlight: true,
    benefits: [
      'Budget opens on last year, with one bar per category and how far under or over it finished',
      'Set yearly budgets, mark costs that come in lumps, and switch to financial years',
      'Tap a category to see its months, largest payments and budget',
    ],
    link: { page: 'bva', label: 'See your Budget' },
    notes: [
      'The Budget page now looks back over a calendar or financial year, instead of opening on the current month',
      'Budgets are yearly amounts. Changing one applies from the start of the year on screen or from this month, and earlier years keep theirs',
      'In the current year, a marker on each bar shows where even spending would be today. Categories marked as coming in lumps are measured against the whole year',
      'Spending with no category, and categories with no budget, are listed separately so nothing drops out of the total',
    ],
  },
  {
    version: '2.13.1',
    date: '2027-01-02',
    title: 'Groundwork for the new design',
    headline: 'Keep each year’s budget when you change it',
    highlight: true,
    benefits: [
      'Transactions in the Transfers category no longer count as spending, even when unpaired',
      'Changing a budget now applies from this month, so past years keep the budget they had',
      'Pages with many transfers load faster',
    ],
    link: { page: 'bva', label: 'See your Budget' },
    notes: [
      'Budgets are now kept as yearly amounts with the month each one starts. Your monthly limits became yearly budgets, and the Budget page works as before',
      'A transaction you put in Transfers is left out of totals, as paired transfers already were',
      'Each import is recorded by account with the dates it covers, ready for showing how fresh each account is',
      'Bills can be marked as ended or as still going, ready for the new Bills page',
    ],
  },
  {
    version: '2.13.0',
    date: '2027-01-02',
    title: 'Your data, kept safe',
    headline: 'Know your data is saved, kept and backed up',
    highlight: true,
    benefits: [
      'Kelda tells you straight away if a change couldn’t be saved, instead of losing it',
      'Settings shows how full storage is, whether the browser keeps your data, and your last backup',
      'Changes in another tab are no longer overwritten, and custom categories survive updates',
    ],
    link: { page: 'settings', label: 'See your data' },
    notes: [
      'When browser storage is full, a save used to fail silently. Kelda now shows a warning with Back up now, and an import that can’t be saved is not added',
      'Kelda asks the browser to keep its data, and warns at sign-in once storage is 80% full',
      'If Kelda is changed in another tab, this tab stops saving until you reload, so it can’t overwrite newer figures',
      'After an import, Kelda offers a backup when the last one is more than a week old',
      'New built-in categories are added alongside yours, rather than replacing your list',
    ],
  },
  {
    version: '2.12.4',
    date: '2027-01-02',
    title: 'Figures fixed across Kelda',
    headline: 'See correct figures on Budget, Bills, Forecast, Super and more',
    highlight: true,
    benefits: [
      'Budget for this year compares spending so far with the budget so far, not the whole year',
      'Bills that may have ended no longer count on the Bills page, as on the Dashboard',
      'Super projections use the 12% guarantee and take off 15% contributions tax',
    ],
    link: { page: 'bva', label: 'See your Budget' },
    notes: [
      'Dates now follow your own time zone. In Sydney, “today” was yesterday before about 10am, and Graphs and Transfers drew every month one month early',
      'Resetting categories no longer wipes custom categories you add afterwards',
      'Insurance counts policies for one person in the cover check, not only joint ones',
      'Net worth names each debt by its type, such as Credit Card, instead of a code',
      'The Bank Accounts goal is measured from the balance when the goal started, so a large balance no longer shows Goal reached straight away',
      'Forecast months with no figures from last year use your average money in and out, and the last figure adds today’s bank balance when Kelda has one',
      'The offset, paydown and rate tools use the property on screen, and a mortgage linked to Liabilities keeps its monthly repayment',
      'Borrowing Power keeps figures you change and averages whole months only',
    ],
  },
  {
    version: '2.12.3',
    date: '2027-01-02',
    title: 'Dashboard figures you can trust',
    headline: 'See your real net worth change and upcoming bills on the Dashboard',
    highlight: true,
    benefits: [
      'The net worth change now comes from your balances, not income minus spending',
      'Bills move on to their next due date, and ones that stopped charging are set aside',
      'Over-budget bars show how far over you are, with fuller category names',
    ],
    link: { page: 'dashboard', label: 'See the Dashboard' },
    notes: [
      'The arrow under net worth compares the end of the period with the end of the month before it. Before, it showed income minus spending, so it always matched Saved',
      'Kelda doesn’t record payments, so a bill whose date had passed stayed overdue for months. Its due date now moves on to the next one on the same schedule',
      'A detected bill with no charge for more than twice its usual gap counts as may have ended, and is left out of the Dashboard totals',
      'Budget bars share one scale, with a line for the limit and the amount over, in the warning colour',
    ],
  },
  {
    version: '2.12.2',
    date: '2027-01-02',
    title: 'Assets start from their purchase date',
    headline: 'See assets in your history only from when you bought them',
    benefits: [
      'A property with no purchase date no longer fills in every past month when another has one',
      'Adding a property starts with an empty form, not the last property’s figures',
    ],
    link: { page: 'assets', label: 'See net worth' },
    notes: [
      'A property with no purchase date counts from its first recorded value, or from the earliest property that has a date, whichever is sooner. If none has a date, it’s still filled in and marked as an estimate',
      'Adding a property no longer copies another property’s value and loan into it. If you already have a duplicate, delete it on the Mortgage page',
      'Portfolio values recorded before your earliest share purchase date no longer count towards net worth. That includes past values of holdings you’ve since deleted. If any holding has no purchase date, recorded values are kept',
    ],
  },
  {
    version: '2.12.1',
    date: '2027-01-01',
    title: 'Net worth worked out properly',
    headline: 'See a net worth history you can trust',
    highlight: true,
    benefits: [
      'A mortgage now starts in the same month as its property, so history no longer plunges and jumps',
      'Correct a balance and every month that used it updates, on Graphs and Net Worth alike',
      'Dashed sections show where a balance was missing or out of date',
    ],
    link: { page: 'assets', label: 'See net worth' },
    notes: [
      'Graphs, Dashboard and Net Worth share one calculation, worked out from the balances you record. The old saved totals are kept as a backup in your data but no longer used',
      'Deleting a liability linked to a property no longer removes the loan from net worth',
      'Credit cards added as a Cash account now count as money owed',
      'Accounts in another currency are converted with an exchange rate you enter in Settings. Until you add one, they’re left out of totals',
      'Net worth ignores transactions dated in the future, and updating one savings account no longer stops spending being counted for the others',
      'A paid-off debt can be set to $0, which keeps it in your history',
      'A super or debt balance recorded for this month also updates the current balance',
    ],
  },
  {
    version: '2.12.0',
    date: '2026-11-15',
    title: 'Import PDF statements',
    headline: 'Import your bank’s PDF statements, not just CSV files',
    benefits: [
      'Upload a PDF statement if your bank doesn’t offer CSV. It’s read on this device',
      'Upload your bank’s CSV as it is: no template or reformatting needed',
      'Kelda remembers the columns you chose for each bank’s file',
    ],
    link: { page: 'upload', label: 'Import a statement' },
    notes: [
      'Upload Transactions now reads PDF statements as well as CSV files, on this device. Check the preview before importing',
      'Upload your bank’s CSV as it is. Files with no header row, such as CommBank’s, keep their first transaction',
      'The template matches bank files: Date, Merchant, Description, Amount (negative is spending), and an optional Category',
      'Impossible dates, month-first dates, amounts like 100.00- or 1.234,56, and broken quotes are caught instead of imported wrongly',
      'Kelda remembers the columns you chose for each bank’s file',
      'Different purchases on the same day for the same amount are no longer skipped as duplicates'
    ]
  },
  {
    version: '2.11.0',
    date: '2026-10-25',
    title: 'What’s new',
    headline: 'See what’s new in Kelda, right on your Dashboard',
    benefits: [
      'After an update, new features show as a card on your Dashboard the first time you open Kelda',
      'Find every update under What’s new in the menu, the bell, or on the sign-in screen',
      'Pages with something new get a New tag until you’ve had a look',
    ],
    notes: [
      'A What’s new card appears on the Dashboard once after a feature update. Dismiss it, or it goes by itself after 14 days',
      'Each person sees it once; dismissing it on your profile doesn’t hide it for anyone else',
      'New What’s new page in the menu, plus a link from the bell and from the version number on the sign-in screen',
      'A New tag marks the page an update added to, until you open it or for 30 days',
    ],
  },
  {
    version: '2.10.3',
    date: '2026-10-25',
    title: 'Single person by default',
    headline: 'Kelda now fits a one-person household',
    benefits: [
      'Kelda is set up for one person unless you add a second in setup or Settings › Profiles',
      'With one person, the second profile and Joint view stay out of your way',
      'Removing a second person keeps their records',
    ],
    notes: [
      'Kelda is set up for one person unless you add a second during setup or in Settings › Profiles',
      'With one person, the second profile, Joint view and their options no longer show on Super, Insurance, Assets, Bills, Investments or Spending',
      'Add or remove a second person in Settings › Profiles. Removing them keeps their records',
      'Setup no longer suggests a “Joint” name for a third account'
    ]
  },
  {
    version: '2.10.2',
    date: '2026-10-25',
    title: 'Tax (Beta) is easier to find',
    headline: 'Tax (Beta) is easier to find and try',
    benefits: [
      'Tax (Beta) is always listed under Beta Features, with a Try it tag until you turn it on',
      'Open it to see what it does before you turn it on',
    ],
    link: { page: 'tax', label: 'Open Tax (Beta)' },
    notes: [
      'Tax (Beta) is now always listed under Beta Features, with a “Try it” tag until you turn it on',
      'Opening it shows what it does and a button to turn it on. It still needs your OK before anything changes',
      'A one-time card on the Dashboard introduces it. Dismiss it and it won’t come back'
    ]
  },
  {
    version: '2.10.1',
    date: '2026-10-25',
    title: 'Tax (Beta): match instalment payments',
    headline: 'Tax (Beta): match each instalment to its payment',
    benefits: [
      'Tax suggests which Spending transaction paid each PAYG instalment',
      'Instalment and tax due dates now show on Bills and in Forecast',
      'Compare your forecast tax with what you’ve paid through instalments and withholding',
    ],
    link: { page: 'tax', label: 'Open Tax (Beta)' },
    notes: [
      'Match a PAYG instalment to the ATO payment in Spending. Tax suggests the likely transaction under each quarter',
      'Year check on the Instalments tab: your forecast tax against the ATO’s instalments plus withholding',
      'Check your instalments credit against ATO online services in the Return worksheet; the return uses the ATO figure once entered',
      'Instalment and tax payment due dates now show on Bills (read-only) and in Forecast',
      'Pick the payment for a notice of assessment from Spending'
    ]
  },
  {
    version: '2.10.0',
    date: '2026-10-25',
    title: 'Goals keep a history',
    headline: 'Goal finish dates now follow your real pace',
    benefits: [
      'Once you add money to a goal, its finish date is based on that goal’s own pace',
      'Link a goal to any of your accounts, not only the first four',
      'Deleting an account no longer touches its goals. They keep their amounts and stop syncing',
    ],
    link: { page: 'goals', label: 'Open Goals' },
    notes: [
      'Goals now keep a history of the money added to them, ready for one-tap contributions in the next update. Your goals and amounts are unchanged',
      'Finish dates now follow each goal’s own pace once it has contributions. A goal linked to an account counts its month-to-month balance changes',
      'You can link a goal to any of your accounts, not only the first four',
      'Deleting an account keeps its goals and their amounts; they just stop syncing',
      'The goals CSV export adds Type, Owner, Status and Contributions columns'
    ]
  },
  {
    version: '2.9.1',
    date: '2026-10-18',
    title: 'Goals fixes',
    headline: 'Goal dates you can trust',
    benefits: [
      'Finish dates use what you’ve actually saved over the last 3 months, not a one-size-fits-all guess',
      'Your Dashboard and Goals page now show the same finish date',
      'Deleted a goal by mistake? You have 5 seconds to undo it',
    ],
    notes: [
      'A goal you’ve reached now shows a green bar and a green “Goal reached”, instead of turning amber and then red as you got closer',
      'Finish dates are now worked out from your actual average savings over the last 3 months, split across your unfinished goals, instead of assuming $500 a month',
      'The dashboard’s Goal Projection card and the Goals page now give the same date',
      'Two goals linked to the same account no longer count its balance twice in Total Saved, and each card says the account is shared',
      'Deleting a goal now asks first, and you can undo it for 5 seconds',
      'Fixed: the goals CSV export had empty Target and Saved columns',
    ],
  },
  {
    version: '2.9.0',
    date: '2026-10-18',
    title: 'Balances for cards and loans',
    headline: 'Import a card or loan statement and its balance fills itself in',
    benefits: [
      'Pick a credit card, BNPL, loan or mortgage when you import a bank file with a running balance',
      'Kelda fills in that debt’s monthly balances and current balance for you',
      'Choose “balances only” so repayments already in your bank account aren’t counted twice',
    ],
    link: { page: 'upload', label: 'Import a file' },
    notes: [
      'When you import a bank file with a running balance, you can now pick a credit card, BNPL, loan or mortgage as well as a cash account',
      'Kelda works out whether the file shows the amount owed as a positive or negative balance, then fills in that liability’s monthly balances and updates its current balance',
      'For card and loan files you can sync balances only, so repayments already in your bank account file aren’t counted twice',
      'Cash Tracker accounts and liabilities list every balance read from a bank file, with its date and the file it came from',
      'Fixed: a card file with a balance column now imports purchases as spending when “Positive amounts are spending” is ticked',
    ],
  },
  {
    version: '2.8.0',
    date: '2026-10-11',
    title: 'Tax (Beta): share awards and tax owed in net worth',
    headline: 'Tax (Beta): know what to set aside when your shares vest',
    benefits: [
      'Record each RSU vest and see the tax to put aside on it, and on the next one coming up',
      'Shares sold within 30 days of vesting are handled correctly, even across financial years',
      'Estimated tax owed comes off net worth and borrowing power, labelled as an estimate. You can turn this off',
    ],
    link: { page: 'tax', label: 'Open Tax (Beta)' },
    notes: [
      'Record each RSU vest from your Equities grant: market value, the exchange rate you used, any sale and whether it matches your ESS statement',
      'Shares sold within 30 days of vesting are taxed at the sale date, which can move the income into the next financial year',
      'See the tax to set aside on each vest and on the next one coming up',
      'Estimated tax owed now shows on Liabilities and comes off net worth and borrowing power, labelled as an estimate. You can turn that off',
      'Enter your notice of assessment to replace the estimate, and mark it paid',
    ],
  },
  {
    version: '2.7.0',
    date: '2026-10-05',
    title: 'Tax (Beta): return worksheet',
    headline: 'Tax (Beta): see your return take shape before you lodge',
    benefits: [
      'A worksheet laid out by ATO label, showing where every figure came from',
      'Interest, capital gains and tagged deductions fill in from what’s already in Kelda',
      'See an estimate of what you’ll pay or get back, and export a pack for your tax agent',
    ],
    link: { page: 'tax', label: 'Open Tax (Beta)' },
    notes: [
      'Enter each employer’s income statement, and see a return worksheet laid out by ATO label, with where every figure came from',
      'Interest comes from your Interest transactions, capital gains from your Equities sales, and deductions from transactions you tag in Spending',
      'Overview shows an estimate of what you’ll pay or get back, and how many sections of the return are ready',
      'Household view puts both returns side by side; they are never added into one tax figure',
      'Export the worksheet as a summary, CSV or printout, or as an agent pack if a tax agent lodges for you',
    ],
  },
  {
    version: '2.6.0',
    date: '2026-10-04',
    title: 'Tax (Beta), off by default',
    headline: 'Tax (Beta): PAYG instalments and ATO due dates in one place',
    benefits: [
      'See your ATO due dates based on how you lodge, whether yourself or through a tax agent',
      'Track each PAYG instalment, when it’s due and what you’ve paid',
      'Turn it on in Settings › Beta features. Estimates only, not tax advice',
    ],
    link: { page: 'tax', label: 'Open Tax (Beta)' },
    notes: [
      'New Tax (Beta) page, hidden until you turn it on in Settings › Beta features. Estimates only, not tax advice, and Kelda can’t lodge',
      'Choose how each person lodges (yourself, a tax agent, or not sure yet) and see the matching ATO due dates, including weekend notes',
      'Track PAYG instalments: amount or rate from your ATO notice, quarterly due dates, statuses and the payments you’ve made',
    ],
  },
  {
    version: '2.5.13',
    date: '2026-10-08',
    title: 'Balances from your bank file',
    highlight: true,
    headline: 'Your account balances can now fill themselves in',
    benefits: [
      'When your bank file includes a running balance, Kelda fills in that account’s monthly balances',
      'A check before import shows anything that doesn’t add up, and nothing changes until you’ve reviewed it',
      'Everyone in your household now sees the same net worth',
    ],
    link: { page: 'cash', label: 'Open Bank Accounts' },
    notes: [
      'When a bank CSV has a running-balance column, Kelda can fill in that account’s Cash Tracker balances for you. Pick the account on the column step',
      'A balance check before import shows anything that doesn’t add up, and nothing is synced until you’ve reviewed it',
      'Accounts with no balance entered for the latest month now carry their last known balance instead of counting as $0',
      'Brenton and Shelley now see the same net worth figure',
    ],
  },
  {
    version: '2.5.12',
    date: '2026-10-08',
    title: 'Checkboxes look like checkboxes',
    headline: 'Checkboxes that look like checkboxes',
    benefits: [
      'Checkboxes and options use your device’s own style, in your theme colour',
      'On phones you can tap the label next to a checkbox, not just the box',
    ],
    notes: [
      'Checkboxes and option buttons across the app use your device’s own style, tinted with the theme colour, instead of showing as blank boxes',
      'On phones, the label beside each checkbox can be tapped too',
    ],
  },
  {
    version: '2.5.11',
    date: '2026-10-08',
    title: 'Easier-to-read text in every theme',
    headline: 'Easier to read in every theme',
    benefits: [
      'Status badges, buttons and green, amber and red amounts have stronger contrast in every theme',
    ],
    notes: [
      'Paid, Due, Overdue and other status badges use stronger text colours, so they’re readable in every theme',
      'Buttons and toggles filled with the theme colour use a label colour that stands out from it. In the Kelda dark theme, those labels are now dark',
      'Form labels and other secondary text in the Kelda dark theme are a little lighter',
      'Green, amber and red amounts and labels are darker in the light themes, so income, warnings and overdue figures are easier to read',
      'Links and selected tabs in the Fintech dark theme use a lighter blue',
      'Smart Rules, import tips, Transfers and Settings no longer show dark patches or faint text in the light themes',
    ],
  },
  {
    version: '2.5.10',
    date: '2026-10-08',
    title: 'More accurate categories',
    headline: 'More of your transactions get the right category on their own',
    benefits: [
      '“Purchase at…” and “Online purchase from…” are matched on the shop’s name',
      'A rule you set for Bunnings now covers every Bunnings store',
      'Fewer odd matches: Uber Eats is food delivery, not a taxi',
    ],
    notes: [
      'Transactions worded “Purchase at…”, “Online purchase from…” or “To… receipt number” are now matched on the shop or payee name, so more of them get a category',
      'A category you set for one of these now also covers the same merchant when your bank words it differently, and “Apply to all” offers the shop name instead of “Purchase”',
      'Categories you set in the past now apply to more of your transactions',
      'Transactions that already got a category keep the same one',
      'Your own category for a brand now covers all its stores: a rule for Bunnings applies to “Bunnings (Artarmon)” too',
      'Large deposits are no longer guessed to be Salary. Ones the app can’t recognise are left for you to categorise',
      'Fewer false matches: “Shelley” no longer counts as Shell petrol, or “hospitality” as a hospital',
      'Uber Eats is filed as food delivery, not a taxi, and Coles Express as petrol',
    ],
  },
  {
    version: '2.5.9',
    date: '2026-10-08',
    title: 'Credit card CSV signs',
    headline: 'Card statements with positive spending import correctly',
    benefits: [
      'New “Positive amounts are spending” option for statements that list purchases as positive',
    ],
    notes: [
      'New “Positive amounts are spending” box on the column step, for card statements that list purchases as positive amounts. It is ticked for American Express files and can be unticked',
    ],
  },
  {
    version: '2.5.8',
    date: '2026-10-08',
    title: 'American Express CSV import',
    highlight: true,
    headline: 'Import your American Express statements',
    benefits: [
      'Amex CSV files now import, with purchases as spending and repayments filed as transfers',
      'Addresses that run over several lines no longer break a transaction into pieces',
    ],
    link: { page: 'upload', label: 'Import a file' },
    notes: [
      'American Express CSV files now import. Purchases come in as expenses, and card repayments are filed under Transfers › Credit Card Payment',
      'Cells that run over several lines, such as Amex addresses, no longer split a transaction into broken rows',
      'Title rows above the column headings are skipped, and dates like “8 Oct 2026” are read correctly',
    ],
  },
  {
    version: '2.5.2',
    date: '2026-10-03',
    title: 'Pets category tidy-up',
    notes: [
      'The Pets category has a cleaner internal name. Your pet transactions, budgets and rules move across automatically',
      'Older backups and exports still import into Pets',
    ],
  },
  {
    version: '2.5.1',
    date: '2026-10-01',
    title: 'Smarter built-in categories',
    notes: [
      'Built-in categorisation rules now cover national brands only, so new users don’t inherit one household’s local cafes and providers. Rules already saved on your device are kept as they are',
      'BPAY payments to the Australian Tax Office are filed as Income Tax',
      'Fewer false matches: “velvet” no longer counts as a vet, or “Toyota” as a toy',
      'For new setups: a few dollars at BP is filed as coffee and snacks, Coles and Woolworths are always Groceries, and Apple charges are Apple Subscriptions',
    ],
  },
  {
    version: '2.5.0',
    date: '2026-10-01',
    title: 'Welcome screen',
    notes: [
      'Opening the app now shows a welcome screen with the Kelda logo and a Sign in button, instead of going straight to the PIN keypad',
      'Locking the app still goes straight back to sign-in',
    ],
  },
  {
    version: '2.4.2',
    date: '2026-10-01',
    title: 'New app icon',
    notes: [
      'New Kelda icon and logo on the home screen, browser tab, sidebar and setup screens',
      'Setup screens are readable in light mode',
      'No more “Detection complete” message every time you unlock',
    ],
  },
  {
    version: '2.4.1',
    date: '2026-10-01',
    title: 'Tab bar uses the app font',
    notes: [
      'Tab bar labels now use the app’s font on every phone, instead of the phone’s own system font',
    ],
  },
  {
    version: '2.4.0',
    date: '2026-09-28',
    title: 'Buy and sell shares, with realised gains',
    notes: [
      'Investments shows one row per stock; open it to Buy, Sell or update the price',
      'Buy adds a new parcel with its own date and cost, and brokerage is included in the cost',
      'Sell uses your oldest parcels first, or lets you choose them, and can be entered in US$',
      'Before you save, a sale shows proceeds, cost base and gain, and how much is from parcels held 12 months or more',
      'Vested RSUs are sold vest by vest, costed at the vest price',
      'Each stock lists its sales; delete one to put the units back',
      '"Realised" shows the gain on sales this financial year',
      'Can’t sell more units than you hold, and deleting a sale asks first',
    ],
  },
  {
    version: '2.3.0',
    date: '2026-09-28',
    title: 'Faster share price updates, US$ prices and correct RSU gains',
    notes: [
      'Update Prices shows one row per code: one price updates every holding with that code, including both owners, extra parcels, RSU grants and options',
      'Enter US-listed prices in US$: set the exchange rate once and they’re converted to A$',
      'Paste prices from your broker or a spreadsheet, one "code price" per line (add US$ for US prices)',
      'Unrealised profit now costs RSUs at their vest price instead of $0, so it’s no longer overstated',
      'Options are valued at the price above their strike everywhere, including the vesting cards',
      'Each price shows how old it is, and Investments flags prices not updated in over 30 days',
      'Adding a holding with a code you already hold fills in its current price',
      'Holdings entered without a code can be linked to the matching stock',
      'Editing a holding no longer resets its price date or drops details the form doesn’t show',
      'Phones: the + button and tab bar no longer cover Investments pop-ups, and the RSU vesting table no longer pushes the page sideways',
    ],
  },
  {
    version: '2.2.2',
    date: '2026-09-28',
    title: 'Share and crypto trades no longer counted as spending or income',
    notes: [
      'Payments to and from brokers, crypto exchanges and Vanguard are now filed as Transfers › Investment Transfer, not Capital Gains',
      'Buying shares no longer shows up as spending, and sale proceeds no longer count as income',
      'More Australian platforms recognised: SelfWealth, Pearler, Stake, CoinSpot, Swyftx, BTC Markets and others',
      'Employee share plan (RSU) sale proceeds from Morgan Stanley are now filed as Bonus income',
      'Fewer false matches: Vanguard Super, distributions, Stake.com and words like "mistake" are left alone',
      'Your own category corrections now take priority over the built-in keyword list, as documented',
      'Existing transactions are unchanged; use Rescan to apply the new rules to past imports',
    ],
  },
  {
    version: '2.2.1',
    date: '2026-09-28',
    title: 'Cash Flow Forecast fix',
    notes: [
      'Cash Flow Forecast now shows its charts, summary figures and month-by-month view instead of an empty page',
      'Opening Forecast picks up your latest account balances as the starting balance, so the Cumulative view is ready without pressing Sync',
      'The Forecast how-to guide now explains how the 12-month forecast is worked out',
    ],
  },
  {
    version: '2.2.0',
    date: '2026-09-27',
    title: 'Bills overhaul, Borrowing Power and Investment Property (Beta)',
    notes: [
      'Bills rebuilt with tabs: Overview, All Bills, Calendar and Subscriptions',
      'Bills: edit/delete confirmed bills, per-bill detail drawer with amount history',
      'Bills: calendar month view with .ics export, subscriptions audit for price creep',
      'Bills: due-soon reminders, household "paid by" split, annual-buffer savings link',
      'Borrowing Power calculator moved under a new "Beta Features" nav section',
      'Borrowing calculator: HEM living-expense benchmark now scales with income',
      'New Investment Property (Beta): rental income, expenses, depreciation and tax report',
      'New "Investment Property" category feeds rent and costs into the module',
      'Investment Property: links to Kelda loans so balance, rate and value stay in sync',
      'Full Backup now includes all your data, not just the core set',
      'Restore a backup from the welcome screen; Erase All now clears everything',
    ],
  },
  {
    version: '2.1.1',
    date: '2026-07-26',
    title: 'Version history, borrowing calculator and onboarding fixes',
    notes: [
      'Added a version history view on login and in Settings',
      'Borrowing calculator: corrected expense mapping and HEM benchmarks',
      'Borrowing calculator: stopped sync wiping imported values',
      'Fixed onboarding data not carrying through to the app',
    ],
  },
  {
    version: '1.0.0',
    date: '2026-07-26',
    title: 'First public beta',
    notes: [
      'Full visual refresh with 10 light/dark themes',
      'Guided first-run setup and Quick Start checklist',
      'CSV import, smart transfer detection and auto-categorisation',
      'Net Worth tracking across super, liabilities and equities',
      'Borrowing Power calculator under Calculators',
      'Added semantic version display on login and in Settings',
    ],
  },
];

// ── On-device upgrade tracking ─────────────────────────────────
// Records the version the user last ran so the app can detect an
// upgrade locally (What's new reads PREV_RUN_VERSION to tell an
// upgrade from a fresh install). This never leaves the device —
// it's just another localStorage value.
var APP_VERSION_KEY = 'cff_app_version';

function getLastRunVersion() {
  try { return localStorage.getItem(APP_VERSION_KEY) || null; }
  catch (e) { return null; }
}

// The version this device ran before this load (null on a fresh
// install). Read before recordCurrentVersion() below overwrites it.
var PREV_RUN_VERSION = getLastRunVersion();

// True when this load is the first run after a version bump.
function isFreshUpgrade() {
  return PREV_RUN_VERSION !== null && PREV_RUN_VERSION !== APP_VERSION;
}

function recordCurrentVersion() {
  try { localStorage.setItem(APP_VERSION_KEY, APP_VERSION); }
  catch (e) { /* storage unavailable — non-fatal */ }
}

// Stamp the running version as soon as this script loads.
recordCurrentVersion();
