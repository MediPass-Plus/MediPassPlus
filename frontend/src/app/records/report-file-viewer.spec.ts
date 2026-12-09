import { ReportFileViewer } from './report-file-viewer';

describe('ReportFileViewer', () => {
  let viewer: ReportFileViewer;

  beforeEach(() => {
    viewer = new ReportFileViewer();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('creates and revokes a temporary URL for the downloaded bytes', () => {
    const createObjectURL = vi.fn(() => 'blob:report');
    const revokeObjectURL = vi.fn();

    vi.stubGlobal('URL', { ...URL, createObjectURL, revokeObjectURL });

    const blob = new Blob(['%PDF-1.7 synthetic']);

    expect(viewer.createUrl(blob)).toBe('blob:report');
    expect(createObjectURL).toHaveBeenCalledWith(blob);

    viewer.revokeUrl('blob:report');

    expect(revokeObjectURL).toHaveBeenCalledWith('blob:report');

    vi.unstubAllGlobals();
  });

  it('opens a blank tab during the click and severs the opener link', () => {
    const tab = { opener: {} } as unknown as Window;
    const open = vi.spyOn(window, 'open').mockReturnValue(tab);

    expect(viewer.openBlankTab()).toBe(tab);
    expect(open).toHaveBeenCalledWith('', '_blank');
    expect(tab.opener).toBeNull();
  });

  it('navigates the tab opened by the click, without leaving the blank page in its history', () => {
    const replace = vi.fn();
    const tab = { closed: false, location: { replace } } as unknown as Window;

    viewer.showInTab(tab, 'blob:report');

    expect(replace).toHaveBeenCalledWith('blob:report');
  });

  it('falls back to a fresh tab when the blank tab is gone', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);
    const closedTab = { closed: true } as unknown as Window;

    viewer.showInTab(closedTab, 'blob:report');

    expect(open).toHaveBeenCalledWith('blob:report', '_blank', 'noopener');
  });

  it('closes a blank tab that will not receive bytes', () => {
    const close = vi.fn();
    const tab = { closed: false, close } as unknown as Window;

    viewer.closeTab(tab);

    expect(close).toHaveBeenCalled();
  });

  it('opens a report in a new tab without an opener', () => {
    const open = vi.spyOn(window, 'open').mockReturnValue(null);

    viewer.open('blob:report');

    expect(open).toHaveBeenCalledWith('blob:report', '_blank', 'noopener');
  });

  it('downloads through an attached anchor with the derived name, then removes it', () => {
    let attachedAtClick = false;
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        attachedAtClick = this.isConnected;
      });

    viewer.download('blob:report', 'report-report-1.pdf');

    expect(click).toHaveBeenCalledTimes(1);
    expect(attachedAtClick).toBe(true);
    expect(document.querySelector('a[download]')).toBeNull();
  });

  it('sets the href, the derived name and noopener on the download anchor', () => {
    let href = '';
    let fileName = '';
    let rel = '';

    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      href = this.href;
      fileName = this.download;
      rel = this.rel;
    });

    viewer.download('blob:report', 'report-report-1.pdf');

    expect(href).toContain('blob:report');
    expect(fileName).toBe('report-report-1.pdf');
    expect(rel).toBe('noopener');
  });
});
