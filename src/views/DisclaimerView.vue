<template>
  <div class="page-wrap disclaimer-page">
    <div class="card disclaimer-card">
      <h1>免责声明</h1>
      <p class="lead">StarMus Web 仅供个人学习、研究与技术交流使用，不提供商业服务。</p>
      <h3>1. 内容来源</h3>
      <p>本站本身不存储、不上传、不分发任何音乐文件。歌曲搜索结果、歌单、排行榜、歌词和评论均来自第三方公开接口；播放地址由用户选择或导入的 LX Music 自定义源脚本动态返回，脚本的运行与网络请求均在你的浏览器中完成。</p>
      <h3>2. 版权说明</h3>
      <p>所有音乐作品、封面、歌词及相关内容的著作权归原权利人及唱片公司所有。如相关内容侵犯了你的合法权益，请联系对应内容提供方或平台处理。本站不对第三方接口、自定义源脚本或代理上游服务的持续可用性作保证。</p>
      <h3>3. 使用规范</h3>
      <p>请勿将本项目用于商业用途、流量变现或面向不特定公众的公开服务。使用第三方自定义源脚本时，请注意甄别脚本来源与安全性；自定义源脚本在浏览器内执行并可能访问其脚本内声明的外部接口。</p>
      <h3>4. 本地数据</h3>
      <p>你的收藏、自建列表、搜索历史、主题偏好与导入的自定义源脚本仅保存在当前浏览器的 localStorage 中。清理浏览器站点数据会同时清除这些信息。</p>
      <div class="back-links"><router-link class="ui-btn primary" to="/search">返回音乐首页</router-link><router-link class="ui-btn" to="/settings">管理音源</router-link></div>
    </div>
  </div>
</template>

<style scoped lang="scss">
.disclaimer-page { max-width: 860px; }
.disclaimer-card { padding: 34px 36px; line-height: 1.85; h1 { margin: 0 0 10px; font-size: 28px; } h3 { margin: 26px 0 8px; font-size: 16px; } p { color: var(--sub); margin: 0; font-size: 14px; } .lead { color: var(--primary); font-weight: 600; } }
.back-links { display: flex; gap: 12px; margin-top: 30px; }
@media (max-width: 767px) { .disclaimer-card { padding: 22px 18px; } }
</style>
