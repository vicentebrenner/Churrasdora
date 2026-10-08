using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/churrasco/{churrascoId:guid}/convidados")]
    [Authorize]
    public class ConvidadosNomeadosController : ControllerBase
    {
        private const string NaoEncontrado = "Churrasco não encontrado ou não pertence a você.";

        private readonly IConvidadoNomeadoRepository _repositorio;
        private readonly ILogger<ConvidadosNomeadosController> _logger;

        public ConvidadosNomeadosController(IConvidadoNomeadoRepository repositorio, ILogger<ConvidadosNomeadosController> logger)
        {
            _repositorio = repositorio;
            _logger = logger;
        }

        private string? UserId => User.FindFirstValue(ClaimTypes.NameIdentifier);

        // Criança não bebe álcool: a marca vale sempre, mesmo que o cliente não mande (ou mande desligada).
        private static bool NaoBebe(TipoConvidado tipo, bool marcado) => tipo == TipoConvidado.Crianca || marcado;

        private static object Dto(ConvidadoNomeado c) => new
        {
            id = c.Id,
            nome = c.Nome,
            tipo = (int)c.Tipo,
            naoBebeAlcool = NaoBebe(c.Tipo, c.NaoBebeAlcool),
            naoComeCarne = c.NaoComeCarne,
            confirmouPresenca = c.ConfirmouPresenca,
            jaPagou = c.JaPagou,
            naoPaga = c.NaoPaga,
            motivoNaoPaga = c.MotivoNaoPaga,
            valorPago = c.ValorPago,
            ajuda = c.Ajuda,
            leva = c.Leva
        };

        [HttpGet]
        public async Task<IActionResult> Listar(Guid churrascoId)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var convidados = await _repositorio.ListarAsync(churrascoId);
                return Ok(convidados.Select(Dto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar convidados do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro ao carregar os convidados." });
            }
        }

        [HttpPost]
        public async Task<IActionResult> Adicionar(Guid churrascoId, [FromBody] DadosConvidado dados)
        {
            try
            {
                var chaves = UserId == null ? null : await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId);
                if (chaves == null) return NotFound(new { mensagem = NaoEncontrado });

                var leva = new List<string>();
                double? valorPago = null;
                var ajuda = 0.0;
                string? motivo = null;
                var erro = ConvidadoNomeadoValidacao.ValidarNome(dados.Nome, out var nome)
                    ?? ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo)
                    ?? ConvidadoNomeadoValidacao.ValidarMotivo(dados.NaoPaga, dados.MotivoNaoPaga, out motivo)
                    ?? ConvidadoNomeadoValidacao.ValidarValores(dados.JaPagou, dados.ValorPago, dados.Ajuda, out valorPago, out ajuda)
                    ?? ConvidadoNomeadoValidacao.ValidarLeva(dados.Leva, chaves, out leva);
                if (erro != null) return BadRequest(new { mensagem = erro });

                if (await _repositorio.ContarAsync(churrascoId) >= ConvidadoNomeadoValidacao.LimiteConvidados)
                    return BadRequest(new { mensagem = $"A lista aceita no máximo {ConvidadoNomeadoValidacao.LimiteConvidados} convidados." });

                var convidado = new ConvidadoNomeado
                {
                    ResultadoId = churrascoId,
                    Nome = nome,
                    Tipo = dados.Tipo,
                    NaoBebeAlcool = NaoBebe(dados.Tipo, dados.NaoBebeAlcool),
                    NaoComeCarne = dados.NaoComeCarne,
                    ConfirmouPresenca = dados.ConfirmouPresenca,
                    JaPagou = dados.JaPagou,
                    NaoPaga = dados.NaoPaga,
                    MotivoNaoPaga = motivo,
                    ValorPago = valorPago,
                    Ajuda = ajuda,
                    Leva = leva
                };
                await _repositorio.AdicionarAsync(new[] { convidado });
                return Ok(Dto(convidado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao adicionar convidado ao churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPost("lote")]
        public async Task<IActionResult> AdicionarEmLote(Guid churrascoId, [FromBody] DadosConvidadosEmLote dados)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var erroTipo = ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo);
                if (erroTipo != null) return BadRequest(new { mensagem = erroTipo });

                if (dados.Nomes == null || dados.Nomes.Count > ConvidadoNomeadoValidacao.LimiteConvidados)
                    return BadRequest(new { mensagem = $"Envie de 1 a {ConvidadoNomeadoValidacao.LimiteConvidados} nomes por vez." });

                var nomes = new List<string>();
                foreach (var bruto in dados.Nomes)
                {
                    if (ConvidadoNomeadoValidacao.NormalizarNome(bruto) == null) continue;
                    var erro = ConvidadoNomeadoValidacao.ValidarNome(bruto, out var nome);
                    if (erro != null) return BadRequest(new { mensagem = erro });
                    nomes.Add(nome);
                }
                if (nomes.Count == 0) return BadRequest(new { mensagem = "Informe pelo menos um nome." });

                var existentes = await _repositorio.ContarAsync(churrascoId);
                if (existentes + nomes.Count > ConvidadoNomeadoValidacao.LimiteConvidados)
                {
                    var cabem = Math.Max(0, ConvidadoNomeadoValidacao.LimiteConvidados - existentes);
                    return BadRequest(new { mensagem = $"A lista aceita no máximo {ConvidadoNomeadoValidacao.LimiteConvidados} convidados (cabem mais {cabem})." });
                }

                var agora = DateTime.UtcNow;
                var novos = nomes.Select((nome, i) => new ConvidadoNomeado
                {
                    ResultadoId = churrascoId,
                    Nome = nome,
                    Tipo = dados.Tipo,
                    NaoBebeAlcool = NaoBebe(dados.Tipo, dados.NaoBebeAlcool),
                    NaoComeCarne = dados.NaoComeCarne,
                    DataCriacao = agora.AddMilliseconds(i)
                }).ToList();
                await _repositorio.AdicionarAsync(novos);
                return Ok(novos.Select(Dto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao adicionar convidados em lote ao churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPut("{convidadoId:guid}")]
        public async Task<IActionResult> Atualizar(Guid churrascoId, Guid convidadoId, [FromBody] DadosConvidado dados)
        {
            try
            {
                var chaves = UserId == null ? null : await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId);
                if (chaves == null) return NotFound(new { mensagem = NaoEncontrado });

                var convidado = await _repositorio.ObterAsync(convidadoId, churrascoId);
                if (convidado == null) return NotFound(new { mensagem = "Convidado não encontrado." });

                var leva = new List<string>();
                double? valorPago = null;
                var ajuda = 0.0;
                string? motivo = null;
                var erro = ConvidadoNomeadoValidacao.ValidarNome(dados.Nome, out var nome)
                    ?? ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo)
                    ?? ConvidadoNomeadoValidacao.ValidarMotivo(dados.NaoPaga, dados.MotivoNaoPaga, out motivo)
                    ?? ConvidadoNomeadoValidacao.ValidarValores(dados.JaPagou, dados.ValorPago, dados.Ajuda, out valorPago, out ajuda)
                    ?? ConvidadoNomeadoValidacao.ValidarLeva(dados.Leva, chaves, out leva);
                if (erro != null) return BadRequest(new { mensagem = erro });

                convidado.Nome = nome;
                convidado.Tipo = dados.Tipo;
                convidado.NaoBebeAlcool = NaoBebe(dados.Tipo, dados.NaoBebeAlcool);
                convidado.NaoComeCarne = dados.NaoComeCarne;
                convidado.ConfirmouPresenca = dados.ConfirmouPresenca;
                convidado.JaPagou = dados.JaPagou;
                convidado.NaoPaga = dados.NaoPaga;
                convidado.MotivoNaoPaga = motivo;
                convidado.ValorPago = valorPago;
                convidado.Ajuda = ajuda;
                convidado.Leva = leva;
                await _repositorio.SalvarAsync();
                return Ok(Dto(convidado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar convidado {ConvidadoId}", convidadoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete("{convidadoId:guid}")]
        public async Task<IActionResult> Remover(Guid churrascoId, Guid convidadoId)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var convidado = await _repositorio.ObterAsync(convidadoId, churrascoId);
                if (convidado == null) return NotFound(new { mensagem = "Convidado não encontrado." });

                await _repositorio.RemoverAsync(convidado);
                return Ok(new { mensagem = "Removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover convidado {ConvidadoId}", convidadoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete]
        public async Task<IActionResult> RemoverTodos(Guid churrascoId)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var removidos = await _repositorio.RemoverTodosAsync(churrascoId);
                return Ok(new { removidos });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao limpar convidados do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }
}
