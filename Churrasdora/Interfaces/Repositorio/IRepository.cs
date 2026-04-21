using System;
using System.Collections.Generic;

namespace Churrasdora.Interfaces.Repositorio
{
    public interface IRepository<T>
    {
        void Add(item);
         Get(Guid id);
        IEnumerable<T> GetAll();
        void Update( item );
        void Delete(Guid id);
    }
}