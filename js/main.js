/**
 * ============================================================
 *  主脚本 - 滚动翻页画廊
 * ============================================================
 *
 *  你需要修改的内容全部在下方「配置区」中，按 ★ 标记找到对应位置
 *  除配置区外，其他代码一般不需要修改
 *
 * ============================================================
 */

(function () {

    /* ==========================================================
       ★ 配置区 —— 从这里开始改
       ==========================================================

       1. images 数组：定义所有要展示的图片
          - url     : 图片路径（相对路径或绝对 URL）
          - caption : 图片对应的标题文字

          示例：
            { url: 'img/product-1.jpg', caption: '产品外观' }
            { url: 'img/product-2.jpg', caption: '核心功能' }

       2. totalImages：自动从 images 数组长度读取，无需手动改

       3. 如需调整滚动灵敏度、动画时长等，见下方「参数区」注释

       ========================================================== */

    const images = [
        { url: 'https://picsum.photos/1920/1080?random=101', caption: '特性一：极简设计' },
        { url: 'https://picsum.photos/1920/1080?random=102', caption: '特性二：强劲性能' },
        { url: 'https://picsum.photos/1920/1080?random=103', caption: '特性三：智能体验' },
        { url: 'https://picsum.photos/1920/1080?random=104', caption: '特性四：安全可靠' },
        { url: 'https://picsum.photos/1920/1080?random=105', caption: '特性五：全球服务' },
    ];

    /* ★ 可扩展：想增加更多图片？按下面格式继续加即可
    { url: 'img/product-6.jpg', caption: '特性六：...' },
    { url: 'img/product-7.jpg', caption: '特性七：...' },
    */

    /* ==========================================================
       ★ 参数区 —— 按需调整
       ==========================================================

       fadeDuration : 图片切换时的淡入淡出时长（毫秒）
                      当前 300 = 0.3 秒，可改为 500、800 等

       scrollLockTime : 滚动防抖间隔（毫秒）
                        防止一次滚轮触发多次切换
                        当前 800ms，可改大/改小

       ========================================================== */
    const fadeDuration = 300;     // ★ 淡入淡出时长（ms）
    const scrollLockTime = 800;  // ★ 滚动防抖间隔（ms）

    /* ==========================================================
       以下为内部逻辑，一般不需要修改
       ========================================================== */
    const totalImages = images.length;

    // DOM 元素引用
    const imgElement    = document.getElementById('dynamicImage');
    const captionElement = document.getElementById('imageCaption');
    const progressFill  = document.getElementById('progressFill');
    const imageCounter  = document.getElementById('imageCounter');
    const galleryHint   = document.getElementById('galleryHint');
    const galleryWrapper = document.querySelector('.gallery-wrapper');

    // 状态变量
    let currentIndex = 0;

    /* ==========================================================
       函数：预加载所有图片
       ==========================================================
       作用：提前加载图片到浏览器缓存，切换时无等待
       无需修改
       ========================================================== */
    function preloadImages() {
        images.forEach(function (img) {
            var image = new Image();
            image.src = img.url;
        });
    }

    /* ==========================================================
       ★ 函数：切换图片
       ==========================================================
       调用方式：updateImage(索引号)
       例如：updateImage(0) → 显示第一张图

       如需修改切换动画效果，看下方注释的 ★ 标记位置
       ========================================================== */
    function updateImage(index) {
        // 索引未变则不重复执行
        if (index === currentIndex) return;
        if (index < 0 || index >= totalImages) return;

        currentIndex = index;

        // ★ 淡出阶段 —— 可调整 opacity 和 transform 效果
        imgElement.style.opacity = '0';
        imgElement.style.transform = 'scale(1.02)';

        // 延时后更换图片并淡入
        setTimeout(function () {
            imgElement.src = images[index].url;
            captionElement.textContent = images[index].caption;

            // ★ 淡入阶段 —— 可调整 opacity 和 transform 效果
            imgElement.style.opacity = '1';
            imgElement.style.transform = 'scale(1)';

            // 更新进度条和计数器
            updateProgressUI(index);
        }, fadeDuration);
    }

    /* ==========================================================
       函数：更新进度条和计数器
       ==========================================================
       根据当前图片索引，更新底部进度条宽度和"X / N"文字
       无需修改
       ========================================================== */
    function updateProgressUI(index) {
        var progress = (index / (totalImages - 1)) * 100;
        progressFill.style.width = progress + '%';
        imageCounter.textContent = (index + 1) + ' / ' + totalImages;
    }

    /* ==========================================================
       ★ 核心函数：根据滚动位置计算当前应显示第几张图
       ==========================================================
       原理：
       1. 获取 .gallery-wrapper 距离视口顶部的距离
       2. 计算总共可滚动距离 = wrapper高度 - 视口高度
       3. 进度 = 已滚动距离 / 总可滚动距离 （范围 0 ~ 1）
       4. 图片索引 = 进度 × 图片总数（取整）

       一般不需要修改，除非你想改变滚动映射逻辑
       ========================================================== */
    function calculateIndexFromScroll() {
        var wrapperRect = galleryWrapper.getBoundingClientRect();
        var windowHeight = window.innerHeight;
        var wrapperHeight = wrapperRect.height;

        // 可滚动的总距离
        var scrollableDistance = wrapperHeight - windowHeight;
        if (scrollableDistance <= 0) return 0;

        // 已滚动的距离
        var scrolled = Math.max(0, Math.min(scrollableDistance, -wrapperRect.top));

        // 进度 0 ~ 1
        var progress = scrolled / scrollableDistance;
        if (progress < 0) progress = 0;
        if (progress > 1) progress = 1;

        // 映射为图片索引
        var index = Math.floor(progress * totalImages);

        return Math.max(0, Math.min(totalImages - 1, index));
    }

    /* ==========================================================
       滚动事件处理
       ==========================================================
       使用 requestAnimationFrame 做节流，保证流畅
       无需修改
       ========================================================== */
    var ticking = false;

    function handleScroll() {
        if (!ticking) {
            window.requestAnimationFrame(function () {
                var targetIndex = calculateIndexFromScroll();

                if (targetIndex !== currentIndex) {
                    updateImage(targetIndex);
                }

                // 滚动到接近末尾时淡出提示文字
                var wrapperRect = galleryWrapper.getBoundingClientRect();
                var progress = Math.max(
                    0,
                    Math.min(1, -wrapperRect.top / (wrapperRect.height - window.innerHeight))
                );

                if (progress > 0.9) {
                    galleryHint.style.opacity = '0';
                } else {
                    galleryHint.style.opacity = '0.7';
                }

                ticking = false;
            });
            ticking = true;
        }
    }

    /* ==========================================================
       初始化
       ==========================================================
       1. 预加载图片
       2. 设置初始图片和 UI
       3. 绑定滚动事件
       无需修改
       ========================================================== */
    function init() {
        preloadImages();
        updateProgressUI(0);

        imgElement.src = images[0].url;
        captionElement.textContent = images[0].caption;

        window.addEventListener('scroll', handleScroll, { passive: true });

        // 初始执行一次
        setTimeout(function () {
            handleScroll();
        }, 50);
    }

    init();

    /* ==========================================================
       欢迎页切出幕布（白色渐变覆盖效果）
       ==========================================================
       原理：
       1. 幕布初始 clip-path: inset(100% 0 0 0) —— 完全藏在视口下方（不可见）
       2. 滚动时，根据 hero 区域被滚出的比例，逐步将 clip-path 底部上移
       3. 100% 时 clip-path: inset(0 0 0 0) —— 完全覆盖视口（纯白）
       4. 超出 hero 区域后幕布淡出，gallery 自然接上

       clip-path: inset(T R B L)
       - B 值：底部边距，0 = 覆盖到底，100vh = 完全隐藏
       ========================================================== */
    /* ==========================================================
       欢迎页切出幕布（平滑动画版）
       ==========================================================
       三阶段：
       ① 滚动 hero 时：白从底部升起覆盖 welcome
       ② hero 刚滚出：全白定格
       ③ 滚动 gallery 时：白从顶部撤退，gallery 紧跟出现

       动画原理：JS 只更新 CSS 变量 --curtain-y，
       CSS transition 控制平滑过渡（不再是一跳一跳的）
       ========================================================== */
    var curtain = document.querySelector('.hero-curtain');

    function updateCurtain() {
        var heroSection = document.querySelector('.hero');
        var heroH       = heroSection.offsetHeight;   // hero 总高（≈ windowH）
        var scrolled    = window.scrollY;             // 页面已滚动高度（px）
        var windowH     = window.innerHeight;

        // ── 阶段一：白幕上升，覆盖 hero ──
        if (scrolled < heroH) {
            // scrolled: 0 → heroH，白从底部升起
            // p = scrolled/heroH: 0=未滚，1=hero完全滚出
            var p = scrolled / heroH;   // 0~1
            // Y: 100%（完全在下方）→ 0%（铺满视口）
            curtain.style.setProperty('--curtain-y', ((1 - p) * 100) + '%');
            curtain.style.opacity = p;
            return;
        }

        // ── 阶段二：hero 刚滚出视口，白全白定格 ──
        var extra = scrolled - heroH;   // 超出 hero 的滚动量

        if (extra < windowH * 0.3) {     // hero 刚滚出后的一小段（约0.3屏），保持全白
            curtain.style.setProperty('--curtain-y', '0%');
            curtain.style.opacity = 1;
            return;
        }

        // ── 阶段三：白从顶部撤退 ──
        // extra 从 windowH*0.3 开始撤退，持续约 windowH（gallery 一屏）
        var retreatStart = windowH * 0.3;
        var retreatRange = windowH;     // 撤退全程约一屏滚动量
        var retreatP = Math.min(1, (extra - retreatStart) / retreatRange);
        // Y: 0% → -100%（白向上移动，白色区域在视口中逐渐上移）
        curtain.style.setProperty('--curtain-y', (-retreatP * 100) + '%');
        curtain.style.opacity = 1 - retreatP;
    }

    // 用原生 scroll 事件（不用 rAF 节流，让 transition 自己平滑）
    window.addEventListener('scroll', updateCurtain, { passive: true });
    setTimeout(updateCurtain, 50);

})();
